import { casesPerPage, type DeadlineQueue } from "@/lib/legal-portfolio";
import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { legalChecklists, legalDeadlineSources, legalDocumentStates } from "@/lib/legal";
import { audit, caseRow, LegalError, staffScope } from "./service";

export type LegalProcess = {id:string;number:string;court:string;label:string;kind:"judicial"|"extrajudicial"};
export type LegalDeadline = {id:string;caseId:string;caseTitle:string;title:string;at:Date;internalAt:Date|null;publicationAt:Date|null;
  source:keyof typeof legalDeadlineSources;state:"pending"|"confirmed"|"done"|"cancelled";process:string|null;
  assignee:string|null;secondReview:boolean;confirmedBy:string|null;reviewedAt:Date|null;taskId:string|null};
export type LegalDocumentRequest = {id:string;title:string;instructions:string;state:keyof typeof legalDocumentStates;note:string;documentId:string|null};
type Entry = {id:string;kind:"time"|"expense";description:string;amount:number|null;minutes:number|null;reimbursable:boolean;at:Date};
const deadlineFields = (pg:ReturnType<typeof getSql>)=>pg`e.id,c.id as "caseId",c.title as "caseTitle",e.title,
  e.occurs_at as at,e.internal_due_at as "internalAt",e.publication_at as "publicationAt",e.deadline_source as source,e.state,
  p.label as process,u.name as assignee,e.second_review as "secondReview",e.confirmed_by as "confirmedBy",e.reviewed_at as "reviewedAt",e.task_id as "taskId"`;

export async function legalDeadlineQueue(actor:SessionContext, queue:DeadlineQueue="all", page=1) {
  const pg = getSql();
  const conditions = {
    all: pg`true`,
    pending: pg`e.state='pending'`,
    unassigned: pg`u.name is null`,
    late: pg`least(e.occurs_at,e.internal_due_at)<now()`,
  };
  const scope = pg`from legal_event e
    join legal_case c on c.organization_id=e.organization_id and c.id=e.case_id
    left join legal_process p on p.id=e.process_id and p.case_id=e.case_id and p.organization_id=e.organization_id
    left join member m on m.id=coalesce(e.assigned_id,c.responsible_id) and m.organization_id=e.organization_id
    left join "user" u on u.id=m.user_id
    where e.organization_id=${actor.organizationId} and e.deadline_source is not null
      and e.state in ('pending','confirmed') and ${staffScope(pg,actor)}`;
  const [[counts], items] = await Promise.all([
    pg<Record<DeadlineQueue,number>[]>`select count(*)::int as "all",
      count(*) filter(where ${conditions.pending})::int as pending,
      count(*) filter(where ${conditions.unassigned})::int as unassigned,
      count(*) filter(where ${conditions.late})::int as late ${scope}`,
    pg<LegalDeadline[]>`select ${deadlineFields(pg)} ${scope} and ${conditions[queue]}
      order by least(e.occurs_at,e.internal_due_at),e.id limit ${casesPerPage} offset ${(page-1)*casesPerPage}`,
  ]);
  return {counts:counts!,items};
}

export async function legalWorkspace(actor:SessionContext,id:string) {
  const pg=getSql(),org=actor.organizationId;
  const row=await caseRow(pg,actor,id);
  if (!row) return null;
  const [processes,deadlines,requests,entries,charges,proposal]=await Promise.all([
    pg<LegalProcess[]>`select id,number,court,label,kind from legal_process where organization_id=${org} and case_id=${id} order by created_at,id`,
    pg<LegalDeadline[]>`select ${deadlineFields(pg)} from legal_event e
      join legal_case c on c.organization_id=e.organization_id and c.id=e.case_id
      left join legal_process p on p.id=e.process_id and p.case_id=e.case_id and p.organization_id=e.organization_id
      left join member m on m.id=coalesce(e.assigned_id,c.responsible_id) and m.organization_id=e.organization_id
      left join "user" u on u.id=m.user_id
      where e.organization_id=${org} and e.case_id=${id} and e.deadline_source is not null order by e.occurs_at limit 100`,
    pg<LegalDocumentRequest[]>`select id,title,instructions,state,review_note as note,document_id as "documentId" from legal_document_request
      where organization_id=${org} and case_id=${id} order by created_at,id limit 100`,
    pg<Entry[]>`select id,kind,description,amount_cents as amount,minutes,reimbursable,recorded_at as at from legal_case_entry
      where organization_id=${org} and case_id=${id} and (kind='time' or ${canUseModule(actor,"finance")})
      order by recorded_at desc limit 150`,
    canUseModule(actor,"finance") && row.lead ? pg<{id:string;amount:number;description:string;due:string;status:string|null}[]>`
      select id,amount_cents as amount,description,due_date as due,payment_status as status from asaas_charge
      where organization_id=${org} and lead_id=${row.lead} and create_state='ready' and environment='production'
      order by due_date,id limit 100` : [],
    canUseModule(actor,"proposals") && row.proposal ? pg<{amount:number;status:string}[]>`
      select total_cents as amount,status from crm_proposal where organization_id=${org} and id=${row.proposal}` : [],
  ]);
  return {processes,deadlines,requests,entries,charges,proposal:proposal[0] ?? null};
}

type Change =
  | {op:"process";record:string|null;label:string;number:string;court:string;kind:"judicial"|"extrajudicial"}
  | {op:"deadline";title:string;source:keyof typeof legalDeadlineSources;process:string|null;assignee:string|null;
    at:Date;publication:Date|null;internal:Date|null;secondReview:boolean}
  | {op:"deadlineState";record:string;state:"confirm"|"review"|"done"|"cancel"}
  | {op:"request";title:string;instructions:string}
  | {op:"checklist";template:keyof typeof legalChecklists}
  | {op:"requestReview";record:string;state:"approved"|"correction";note:string}
  | {op:"entry";kind:"time"|"expense";description:string;amount:number|null;minutes:number|null;reimbursable:boolean};

export async function changeLegalWorkspace(actor:SessionContext,id:string,input:Change) {
  const org=actor.organizationId;
  return getSql().begin(async tx=>{
    const row=await caseRow(tx,actor,id,true);
    if (!row) throw new LegalError("Caso indisponível.");
    let record:string|null=null;
    switch(input.op) {
      case "process": {
        const [duplicate]=input.number?await tx`select id from legal_process where organization_id=${org}
          and case_id=${id} and number=${input.number} and (${input.record}::uuid is null or id<>${input.record})`:[];
        if(duplicate) throw new LegalError("Este processo já está vinculado ao caso.");
        if(input.record) {
          const [current]=await tx`select number,court from legal_process where organization_id=${org} and case_id=${id} and id=${input.record}`;
          if(!current) throw new LegalError("Processo indisponível.");
          if(current.number!==input.number||current.court!==input.court)
            await tx`delete from legal_process_movement where organization_id=${org} and case_id=${id} and process_id=${input.record}`;
          await tx`update legal_process set label=${input.label},number=${input.number},court=${input.court},kind=${input.kind}
            where organization_id=${org} and case_id=${id} and id=${input.record}`;
          record=input.record;break;
        }
        const [created]=await tx`insert into legal_process(organization_id,case_id,label,number,court,kind)
          values(${org},${id},${input.label},${input.number},${input.court},${input.kind}) on conflict do nothing returning id`;
        if (!created) throw new LegalError("Este processo já está vinculado ao caso.");
        record=String(created.id);break;
      }
      case "deadline": {
        if (input.internal && input.internal.getTime() > input.at.getTime()) throw new LegalError("O prazo interno deve ser igual ou anterior ao prazo final.");
        if (input.publication && input.publication.getTime() > input.at.getTime()) throw new LegalError("A data da publicação deve ser anterior ao prazo final.");
        if (input.process && !(await tx`select id from legal_process where id=${input.process} and organization_id=${org} and case_id=${id}`).length)
          throw new LegalError("Selecione um processo deste caso.");
        if (input.assignee && !(await tx`select m.id from member m join legal_case c on c.organization_id=m.organization_id
          where m.id=${input.assignee} and c.id=${id} and c.organization_id=${org} and legal_can_read(c,m.user_id,m.role='owner')`).length)
          throw new LegalError("O responsável precisa ter acesso ao caso.");
        const [created]=await tx`insert into legal_event(organization_id,case_id,kind,title,occurs_at,process_id,assigned_id,
          deadline_source,publication_at,internal_due_at,second_review)
          values(${org},${id},'deadline',${input.title},${input.at.toISOString()},${input.process},${input.assignee},
            ${input.source},${input.publication?.toISOString() ?? null},${input.internal?.toISOString() ?? null},${input.secondReview}) returning id`;
        record=String(created!.id);break;
      }
      case "deadlineState": {
        const [event]=await tx`select state,second_review,confirmed_by,reviewed_at from legal_event
          where organization_id=${org} and case_id=${id} and id=${input.record} and deadline_source is not null for update`;
        if (!event || ["done","cancelled"].includes(event.state)) throw new LegalError("Prazo indisponível.");
        const user=actor.userId;
        if (input.state==="confirm" && (event.confirmed_by || event.state!=="pending")) throw new LegalError("O prazo já foi conferido.");
        if (input.state==="review" && (!event.second_review || !event.confirmed_by || event.confirmed_by===user || event.reviewed_at))
          throw new LegalError("Outra pessoa com acesso ao caso precisa fazer a segunda conferência.");
        if (input.state==="done" && event.state!=="confirmed") throw new LegalError("Confirme o prazo antes de concluir.");
        const state=input.state==="cancel"?"cancelled":input.state==="done"?"done":
          input.state==="review" || !event.second_review?"confirmed":"pending";
        await tx`update legal_event set state=${state},
          confirmed_by=case when ${input.state}='confirm' then ${user} else confirmed_by end,
          confirmed_at=case when ${input.state}='confirm' then now() else confirmed_at end,
          reviewed_by=case when ${input.state}='review' then ${user} else reviewed_by end,
          reviewed_at=case when ${input.state}='review' then now() else reviewed_at end
          where organization_id=${org} and case_id=${id} and id=${input.record}`;
        record=input.record;break;
      }
      case "request":
      case "checklist": {
        const titles=input.op==="request"?[input.title]:[...legalChecklists[input.template].items];
        const instructions=input.op==="request"?input.instructions:"";
        await tx`insert into legal_document_request(organization_id,case_id,title,instructions)
          select ${org},${id},t.title,${instructions} from unnest(${tx.array(titles)}::text[]) t(title)
          where not exists(select 1 from legal_document_request d where d.organization_id=${org} and d.case_id=${id} and lower(d.title)=lower(t.title))`;
        break;
      }
      case "requestReview": {
        const [changed]=await tx`update legal_document_request set state=${input.state},review_note=${input.note},updated_at=now()
          where organization_id=${org} and case_id=${id} and id=${input.record} and state='received' returning id`;
        if (!changed) throw new LegalError("O documento precisa ter sido recebido para ser revisado.");
        record=input.record;break;
      }
      case "entry": {
        if (input.kind==="expense" && !canUseModule(actor,"finance",true)) throw new LegalError("Sem acesso para registrar despesas.");
        const [created]=await tx`insert into legal_case_entry(organization_id,case_id,kind,description,amount_cents,minutes,reimbursable,actor_id)
          values(${org},${id},${input.kind},${input.description},${input.amount},${input.minutes},${input.reimbursable},${actor.userId}) returning id`;
        record=String(created!.id);break;
      }
    }
    await audit(tx,org,id,actor.userId,input.op,record);
    await tx`update legal_case set updated_at=now() where organization_id=${org} and id=${id}`;
  });
}
