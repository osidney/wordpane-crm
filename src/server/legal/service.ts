import {casesPerPage,type CaseFilters} from "@/lib/legal-portfolio";
import { createHmac } from "node:crypto";
import type { ISql } from "postgres";
import { z } from "zod";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { decryptSecret, encryptSecret, type EncryptedValue } from "@/lib/crypto";
import { nativeLinkFilter, nativeVisibility } from "@/server/access/scope";
import { getSql } from "@/lib/db";
import { legalEvents, legalEventStates, legalHref, legalStages } from "@/lib/legal";
import { dayIsoInTz, timeInTz } from "@/lib/time/slots";
import { createTask } from "@/server/tasks/service";
import type { AgendaEntry } from "@/server/agenda/events";
import type { PortalMember } from "@/server/customer-portal/access";
import type { readAttachment } from "@/server/customer-portal/requests";

type Attachment = NonNullable<Awaited<ReturnType<typeof readAttachment>>>;
type Staff = Pick<SessionContext, "organizationId" | "userId" | "role">;
type Row = {
  id: string; contactId: string; creatorId: string; responsibleId: string | null;
  contact: string; title: string; practice: string; source: keyof typeof import("@/lib/legal").legalSources;
  stage: keyof typeof legalStages; reviewed: Date | null; processNumber: string; summary: string;
  portalTitle: string; portalEnabled: boolean; conversation: string | null; lead: string | null; mail: string | null; proposal: string | null;
};
type Event = { id: string; title: string; kind: keyof typeof legalEvents; state: keyof typeof legalEventStates; at: Date | string; shared: boolean; taskId: string | null };

export class LegalError extends Error {}

const caseColumns = (sql: ISql) => sql`c.id,c.title,c.practice,c.source,c.stage,p.name as contact,c.contact_id as "contactId",
  c.creator_id as "creatorId",c.responsible_id as "responsibleId",c.conflict_reviewed_at as reviewed,
  c.internal_summary as summary,c.process_number as "processNumber",c.portal_title as "portalTitle",
  c.portal_enabled as "portalEnabled",c.conversation_id as conversation,c.lead_id as lead,c.mail_thread_id as mail,c.proposal_id as proposal`;

export const staffScope = (sql: ISql, actor: Staff) => sql`legal_can_read(c,${actor.userId},${actor.role === "owner"})`;

export const legalNameKey = (name: string) => name.normalize("NFKD").replace(/\p{Diacritic}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();

export function legalDocumentKey(value: string, org: string) {
  const digits = value.replace(/\D/g,"");
  if (!digits) return null;
  if (![11,14].includes(digits.length)) throw new LegalError("Informe os 11 dígitos do CPF ou os 14 do CNPJ.");
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("Segredo de autenticação indisponível");
  return createHmac("sha256",secret).update(org + ":legal:" + digits).digest("hex");
}

// A fila e os indicadores devem usar os mesmos critérios e a mesma visibilidade de caso.
function caseQueuesSql(pg:ISql,actor:Staff) {
  const open=pg`c.stage not in ('closed','declined')`;
  return {
    all:pg`true`,
    open,
    mine:pg`${open} and exists(select 1 from member m where m.id=c.responsible_id and m.organization_id=c.organization_id and m.user_id=${actor.userId})`,
    triage:pg`c.stage in ('intake','review')`,
    late:pg`exists(select 1 from legal_event v where v.organization_id=c.organization_id and v.case_id=c.id
      and v.kind='deadline' and v.state in ('pending','confirmed') and least(v.internal_due_at,v.occurs_at)<now())`,
  };
}

export async function legalSummary(actor:Staff){
  const pg=getSql(), q=caseQueuesSql(pg,actor);
  const [row]=await pg<Record<Exclude<CaseFilters["queue"],"all">,number>[]>`
    select count(*) filter(where ${q.open})::int as open, count(*) filter(where ${q.mine})::int as mine,
      count(*) filter(where ${q.triage})::int as triage, count(*) filter(where ${q.late})::int as late
    from legal_case c where c.organization_id=${actor.organizationId} and ${staffScope(pg,actor)}`;
  return row!;
}

export async function legalList(actor: Staff, search: string, stage?: keyof typeof legalStages, queue:CaseFilters["queue"]="all",page=1) {
  const pg = getSql();
  const condition=caseQueuesSql(pg,actor)[queue];
  return pg<{
    id:string;title:string;practice:string;contact:string;stage:keyof typeof legalStages;total:number;
    responsible:string|null;deadline:Date|string|null;late:boolean|null;
  }[]>`
    with cases as (
      select c.id,c.title,c.practice,p.name as contact,c.stage,c.responsible_id,c.organization_id,c.updated_at,count(*) over()::int as total
      from legal_case c join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
      where c.organization_id=${actor.organizationId} and ${staffScope(pg,actor)} and (${condition})
      and (${!stage} or c.stage=${stage ?? ""})
      and (strpos(lower(c.title||' '||p.name||' '||c.practice||' '||c.process_number),lower(${search}))>0 or exists(select 1 from legal_process j where j.organization_id=c.organization_id
        and j.case_id=c.id and (strpos(lower(j.label),lower(${search}))>0 or strpos(j.number,${search.replace(/[^0-9]/g,"")})>0
          and ${/\d/.test(search)})))
      order by c.updated_at desc,c.id limit ${casesPerPage} offset ${(page-1)*casesPerPage}
    )
    select c.id,c.title,c.practice,c.contact,c.stage,c.total,u.name as responsible,
      e.deadline,e.deadline<now() as late from cases c
    left join member m on m.organization_id=c.organization_id and m.id=c.responsible_id
    left join "user" u on u.id=m.user_id
    left join lateral (
      select min(least(v.internal_due_at,v.occurs_at)) as deadline from legal_event v
      where v.organization_id=c.organization_id and v.case_id=c.id and v.kind='deadline' and v.state in ('pending','confirmed')
    ) e on true
    order by c.updated_at desc,c.id`;
}

export async function caseRow(sql: ISql, actor: Staff, id: string, lock = false) {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await sql<Row[]>`select ${caseColumns(sql)} from legal_case c
    join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
    where c.organization_id=${actor.organizationId} and c.id=${id} and ${staffScope(sql,actor)}
    ${lock ? sql`for update of c` : sql``}`;
  return row ?? null;
}

export async function legalContacts(actor: SessionContext, search: string, source: { conversation?: string; lead?: string; contact?: string }) {
  const org = actor.organizationId;
  const sql = getSql();
  if (source.conversation) return sql<{id:string; name:string}[]>`select p.id,p.name from contact p join conversation t
    on t.organization_id=p.organization_id and t.contact_id=p.id where t.organization_id=${org}
    and t.id=${source.conversation} and not t.is_test and p.archived_at is null ${nativeVisibility(sql,actor,"t")} ${nativeLinkFilter(sql,actor,"contact","p")}`;
  if (source.lead) return sql<{id:string; name:string}[]>`select p.id,p.name from contact p join lead l
    on l.organization_id=p.organization_id and l.contact_id=p.id where l.organization_id=${org}
    and l.id=${source.lead} and p.archived_at is null ${nativeLinkFilter(sql,actor,"lead","l")}`;
  return sql<{id:string; name:string}[]>`select p.id,p.name from contact p where p.organization_id=${org} and p.archived_at is null ${nativeLinkFilter(sql,actor,"contact","p")}
    and (${!source.contact} or id=${source.contact ?? ""})
    and strpos(lower(name||' '||coalesce(phone,'')),lower(${search}))>0 order by name,id limit 60`;
}

export async function audit(sql: ISql, org: string, id: string, actor: string, action: string, record: string | null = null) {
  await sql`insert into legal_audit(organization_id,case_id,actor,action,record_id) values(${org},${id},${actor},${action},${record})`;
}
export async function createLegalCase(actor: SessionContext, input: { contact:string; title:string; practice:string; source:string; conversation:string; lead:string; mail:string; summary:string }) {
  const org = actor.organizationId;
  return getSql().begin(async tx => {
    if (input.conversation) {
      const [linked] = await tx<{id:string}[]>`select c.id from legal_case c where c.organization_id=${org} and c.conversation_id=${input.conversation}
        and c.stage not in ('closed','declined') and ${staffScope(tx,actor)}`;
      if (linked) return linked.id;
    }
    const [row] = await tx<{id:string; name:string}[]>`
      with inserted as (
        insert into legal_case(organization_id,contact_id,creator_id,responsible_id,conversation_id,lead_id,mail_thread_id,title,practice,source,internal_summary)
        select ${org},p.id,${actor.userId},m.id,nullif(${input.conversation},''),nullif(${input.lead},''),nullif(${input.mail},''),${input.title},${input.practice},${input.source},${input.summary}
        from contact p join member m on m.organization_id=p.organization_id and m.user_id=${actor.userId}
        where p.organization_id=${org} and p.id=${input.contact} and p.archived_at is null ${nativeLinkFilter(tx,actor,"contact","p")}
          and (${!input.conversation} or exists(select 1 from conversation t where t.organization_id=${org} and t.id=${input.conversation} and t.contact_id=p.id and not t.is_test ${nativeVisibility(tx,actor,"t")}))
          and (${!input.lead} or exists(select 1 from lead l where l.organization_id=${org} and l.id=${input.lead} and l.contact_id=p.id ${nativeLinkFilter(tx,actor,"lead","l")}))
        on conflict do nothing returning id,contact_id
      ) select i.id,p.name from inserted i join contact p on p.id=i.contact_id and p.organization_id=${org}`;
    if (!row) throw new LegalError("Confira o contato e os vínculos. A conversa pode já ter um atendimento em andamento.");
    await tx`insert into legal_party(organization_id,case_id,name,name_key,role) values(${org},${row.id},${row.name},${legalNameKey(row.name)},'client')`;
    await audit(tx,org,row.id,actor.userId,"created");
    return row.id;
  });
}

async function conflictCount(sql:ISql, org:string, id:string) {
  const [row] = await sql<{ matches:number }[]>`
    select count(distinct other.case_id)::int as matches
    from legal_party current
    join legal_party other on other.organization_id=current.organization_id and other.case_id<>current.case_id
      and (other.name_key=current.name_key or (current.document_hash is not null and other.document_hash=current.document_hash))
    where current.organization_id=${org} and current.case_id=${id}
      and (current.role <> other.role or current.role <> 'client')`;
  return row?.matches ?? 0;
}

export async function legalDetails(actor: Staff, id:string, links: {proposals:boolean; team:boolean}) {
  const sql = getSql(), org = actor.organizationId;
  const row = await caseRow(sql,actor,id);
  if (!row) return null;
  const [parties,events,updates,documents,matches,proposals,members,access,history] = await Promise.all([
    sql<{id:string;name:string;role:keyof typeof import("@/lib/legal").legalRoles}[]>`select id,name,role from legal_party where organization_id=${org} and case_id=${id} order by role,name`,
    sql<Event[]>`select id,title,kind,occurs_at as at,state,shared,task_id as "taskId" from legal_event where organization_id=${org} and case_id=${id} and deadline_source is null order by occurs_at desc limit 100`,
    sql<{id:string;body:string;shared:boolean;at:Date|string}[]>`select id,body,shared,created_at as at from legal_update where organization_id=${org} and case_id=${id} order by created_at desc limit 100`,
    sql<{id:string;filename:string;shared:boolean;uploadedBy:string}[]>`select id,filename,shared,uploaded_by as "uploadedBy" from legal_document where organization_id=${org} and case_id=${id} order by created_at desc limit 100`,
    conflictCount(sql,org,id),
    links.proposals ? sql<{id:string;title:string;status:string}[]>`select id,title,status from crm_proposal where organization_id=${org} and contact_id=${row.contactId} order by updated_at desc limit 50` : [],
    links.team ? sql<{id:string;name:string}[]>`select m.id,u.name from member m join "user" u on u.id=m.user_id where m.organization_id=${org} order by u.name` : [],
    links.team ? sql<{id:string}[]>`select member_id as id from legal_case_access where organization_id=${org} and case_id=${id}` : [],
    links.team ? sql<{id:string;action:string;at:Date;name:string|null}[]>`
      select a.id::text,a.action,a.created_at as at,u.name from legal_audit a left join "user" u on u.id=a.actor
      where a.organization_id=${org} and a.case_id=${id} order by a.id desc limit 50` : [],
  ]);
  await audit(sql,org,id,actor.userId,"viewed");
  return {row,parties,events,updates,documents,matches,proposals,members,access,history};
}

export type LegalChange =
  | {op:"details";title:string;practice:string;summary:string;process:string;stage:keyof typeof legalStages}
  | {op:"party";name:string;role:string;document:string}
  | {op:"review";acknowledged:boolean}
  | {op:"event";title:string;kind:string;at:Date}
  | {op:"eventState";record:string;state:string;shared:boolean}
  | {op:"update";body:string;shared:boolean}
  | {op:"portal";title:string;enabled:boolean}
  | {op:"document";file:Attachment}
  | {op:"documentVisibility";record:string;shared:boolean}
  | {op:"access";member:string;mode:"grant"|"revoke"|"responsible"}
  | {op:"links";lead:string;proposal:string};

export async function changeLegalCase(actor: SessionContext, id:string, input:LegalChange) {
  const org=actor.organizationId;
  await getSql().begin(async tx => {
    const row=await caseRow(tx,actor,id,true);
    if (!row) throw new LegalError("Atendimento indisponível.");
    const manages=actor.role==="owner" || actor.userId===row.creatorId || !!(await tx`select 1 from member where organization_id=${org} and id=${row.responsibleId} and user_id=${actor.userId}`).length;
    if (["access","portal","review","links"].includes(input.op) && !manages) throw new LegalError("Apenas a gestão do caso pode alterar esta configuração.");
    switch (input.op) {
      case "details":
        if (["consultation","engagement","active"].includes(input.stage) && !row.reviewed) throw new LegalError("Conclua a verificação de conflitos antes de avançar.");
        await tx`update legal_case set title=${input.title},practice=${input.practice},internal_summary=${input.summary},
          stage=${input.stage},process_number=${input.process},portal_enabled=portal_enabled and ${["active","closed"].includes(input.stage)}
          where organization_id=${org} and id=${id}`;
        break;
      case "party":
        if (!legalNameKey(input.name)) throw new LegalError("Informe o nome da parte.");
        await tx`insert into legal_party(organization_id,case_id,name,name_key,role,document_hash)
          values(${org},${id},${input.name},${legalNameKey(input.name)},${input.role},${legalDocumentKey(input.document,org)})
          on conflict (case_id,name_key,role) do update set document_hash=coalesce(excluded.document_hash,legal_party.document_hash)`;
        await tx`update legal_case set conflict_reviewed_at=null,conflict_reviewed_by=null where organization_id=${org} and id=${id}`;
        break;
      case "review":
        if (!input.acknowledged) throw new LegalError("Confirme a revisão das partes e das possíveis coincidências.");
        await tx`update legal_case set conflict_reviewed_at=now(),conflict_reviewed_by=${actor.userId} where organization_id=${org} and id=${id}`;
        break;
      case "event":
        if (input.kind==="consultation" && !row.reviewed) throw new LegalError("Revise possíveis conflitos antes de marcar a consulta.");
        await tx`insert into legal_event(organization_id,case_id,title,kind,occurs_at)
          values(${org},${id},${input.title},${input.kind},${input.at.toISOString()})`;
        break;
      case "eventState": {
        const result=await tx`update legal_event set state=${input.state},shared=${input.shared} and ${input.state==="confirmed"}
          where organization_id=${org} and case_id=${id} and id=${input.record} and deadline_source is null returning id`;
        if (!result.length) throw new LegalError("Compromisso indisponível.");
        break;
      }
      case "update":
        await tx`insert into legal_update(organization_id,case_id,body,shared) values(${org},${id},${input.body},${input.shared})`;break;
      case "portal":
        if(input.enabled && (!["active","closed"].includes(row.stage) || !input.title)) throw new LegalError("Defina um título para o cliente e ative o caso antes de publicá-lo.");
        await tx`update legal_case set portal_enabled=${input.enabled},portal_title=${input.title} where organization_id=${org} and id=${id}`;break;
      case "document":
        await tx`insert into legal_document(organization_id,case_id,filename,content,uploaded_by)
          values(${org},${id},${input.file.name},${JSON.stringify(encryptSecret(input.file.data.toString("base64")))}::text::jsonb,'staff')`;break;
      case "documentVisibility": {
        const result=await tx`update legal_document set shared=${input.shared} where organization_id=${org} and case_id=${id} and id=${input.record} returning id`;
        if (!result.length) throw new LegalError("Documento indisponível.");
        break;
      }
      case "access": {
        const [member]=await tx`select id from member where organization_id=${org} and id=${input.member}`;
        if (!member) throw new LegalError("Pessoa indisponível.");
        if (input.mode==="responsible") await tx`update legal_case set responsible_id=${input.member} where organization_id=${org} and id=${id}`;
        else if (input.mode==="revoke") await tx`delete from legal_case_access where organization_id=${org} and case_id=${id} and member_id=${input.member}`;
        else await tx`insert into legal_case_access(organization_id,case_id,member_id) values(${org},${id},${input.member}) on conflict do nothing`;
        break;
      }
      case "links": {
        const result=await tx`update legal_case set lead_id=nullif(${input.lead},''),proposal_id=nullif(${input.proposal},'')::uuid
          where organization_id=${org} and id=${id}
          and (${!input.lead} or exists(select 1 from lead l where l.organization_id=${org} and l.id=${input.lead} and l.contact_id=${row.contactId} ${nativeLinkFilter(tx,actor,"lead","l")}))
          and (${!input.proposal} or exists(select 1 from crm_proposal p where p.organization_id=${org} and p.id=nullif(${input.proposal},'')::uuid and p.contact_id=${row.contactId}))
          returning id`;
        if (!result.length) throw new LegalError("Selecione uma negociação ou proposta do mesmo contato.");
        break;
      }
    }
    await tx`update legal_case set updated_at=now() where organization_id=${org} and id=${id}`;
    await audit(tx,org,id,actor.userId,input.op,"record" in input ? input.record : null);
  });
}

export function portalScope(sql:ISql, member:PortalMember) {
  return sql`c.organization_id=${member.org} and c.contact_id=${member.contactId} and c.portal_enabled
    and c.stage in ('active','closed')`;
}

export async function legalPortal(member:PortalMember, id?:string) {
  const sql=getSql();
  const list=await sql<{id:string; title:string; stage:keyof typeof legalStages}[]>`
    select c.id,c.portal_title as title,c.stage from legal_case c where ${portalScope(sql,member)} order by c.updated_at desc limit 60`;
  if (!id || !list.some(item=>item.id===id)) return { list, current:null };
  const [updates,events,documents,requests]=await Promise.all([
    sql<{id:string;body:string;at:Date|string}[]>`select n.id,n.body,n.created_at as at from legal_update n
      join legal_case c on c.organization_id=n.organization_id and c.id=n.case_id where ${portalScope(sql,member)} and c.id=${id} and n.shared order by n.created_at desc limit 50`,
    sql<Event[]>`select e.id,e.title,e.kind,e.occurs_at as at from legal_event e
      join legal_case c on c.organization_id=e.organization_id and c.id=e.case_id where ${portalScope(sql,member)} and c.id=${id}
      and e.shared and e.state='confirmed' order by e.occurs_at limit 50`,
    sql<{id:string;filename:string}[]>`select d.id,d.filename from legal_document d
      join legal_case c on c.organization_id=d.organization_id and c.id=d.case_id where ${portalScope(sql,member)} and c.id=${id}
      and (d.shared or d.uploaded_by='client') order by d.created_at desc limit 50`,
    sql<{id:string;title:string;instructions:string;state:keyof typeof import("@/lib/legal").legalDocumentStates;reviewNote:string}[]>`
      select d.id,d.title,d.instructions,d.state,d.review_note as "reviewNote" from legal_document_request d
      join legal_case c on c.organization_id=d.organization_id and c.id=d.case_id where ${portalScope(sql,member)} and c.id=${id}
      order by d.created_at,d.id limit 100`,
  ]);
  return {list,current:{id,updates,events,documents,requests}};
}

export async function uploadLegalPortal(member:PortalMember, id:string, file:Attachment, requestId?:string) {
  await getSql().begin(async tx=>{
    const [row]=await tx<{id:string}[]>`insert into legal_document(organization_id,case_id,filename,content,uploaded_by)
      select c.organization_id,c.id,${file.name},${JSON.stringify(encryptSecret(file.data.toString("base64")))}::text::jsonb,'client' from legal_case c
      where ${portalScope(tx,member)} and c.id=${id} and c.stage='active' for update of c returning id`;
    if (!row) throw new LegalError("O envio está indisponível para este caso.");
    if (requestId) {
      const [request]=await tx`update legal_document_request set state='received',document_id=${row.id},review_note='',updated_at=now()
        where organization_id=${member.org} and case_id=${id} and id=${requestId} and state in ('pending','correction') returning id`;
      if (!request) throw new LegalError("Este documento já foi enviado ou a solicitação está indisponível.");
    }
    await audit(tx,member.org,id,"portal:"+member.id,"clientUpload",row.id);
  });
}

export async function downloadLegal(actor: {staff:Staff}|{client:PortalMember}, id:string) {
  if (!z.uuid().safeParse(id).success) return null;
  return getSql().begin(async tx=>{
    const isStaff="staff" in actor;
    const scope=isStaff ? tx`c.organization_id=${actor.staff.organizationId} and ${staffScope(tx,actor.staff)}` :
      tx`${portalScope(tx,actor.client)} and (d.shared or d.uploaded_by='client')`;
    const [file]=await tx<{caseId:string;org:string;name:string;data:string}[]>`select c.id as "caseId",c.organization_id as org,d.filename as name,d.content::text as data
      from legal_document d join legal_case c on c.organization_id=d.organization_id and c.id=d.case_id where d.id=${id} and ${scope}`;
    if (!file) return null;
    await audit(tx,file.org,file.caseId,isStaff ? actor.staff.userId : "portal:"+actor.client.id,"download",id);
    return {name:file.name,data:Buffer.from(decryptSecret(JSON.parse(file.data) as EncryptedValue),"base64")};
  });
}

export async function legalAgendaRows(actor:SessionContext,start:Date,end:Date,timezone:string,personal:boolean):Promise<AgendaEntry[]> {
  if (!canUseModule(actor,"legal")) return [];
  const sql=getSql();
  const rows=await sql<{ id:string;caseId:string;kind:keyof typeof legalEvents;at:Date;state:string;internal:boolean }[]>`
    select e.id || case when dates.internal then '-internal' else '' end as id,c.id as "caseId",e.kind,dates.at,
      e.state,dates.internal from legal_event e
    join legal_case c on c.organization_id=e.organization_id and c.id=e.case_id
    cross join lateral (values(e.occurs_at,false),(e.internal_due_at,true)) dates(at,internal)
    where e.organization_id=${actor.organizationId} and ${staffScope(sql,actor)}
      and (e.state='confirmed' or (e.kind='deadline' and e.deadline_source is not null and e.state='pending'))
      and dates.at>=${start.toISOString()}::timestamptz and dates.at<${end.toISOString()}::timestamptz
      and (not ${personal} or exists(select 1 from member m where m.organization_id=c.organization_id and
        m.id=coalesce(e.assigned_id,c.responsible_id) and m.user_id=${actor.userId}))`;
  return rows.map(row=>({id:row.id,kind:"legal",day:dayIsoInTz(new Date(row.at),timezone),time:timeInTz(new Date(row.at).toISOString(),timezone),
    name:row.internal?"Prazo interno":row.kind==="consultation"?"Consulta jurídica":row.kind==="hearing"?"Audiência":legalEvents[row.kind]+" jurídico",
    description:"Advocacia",status:row.state==="pending"?"A confirmar":"Confirmado",recordHref:legalHref(row.caseId),recordLabel:"Abrir caso"}));
}

export async function legalReminder(actor:SessionContext,caseId:string,eventId:string,minutes:number) {
  const org=actor.organizationId;
  await getSql().begin(async tx=>{
    if (!await caseRow(tx,actor,caseId,true)) throw new LegalError("Atendimento indisponível.");
    const [event]=await tx<{at:Date|string; taskId:string|null;assignee:string|null}[]>`select coalesce(internal_due_at,occurs_at) as at,task_id as "taskId",assigned_id as assignee from legal_event
      where organization_id=${org} and case_id=${caseId} and id=${eventId} and state='confirmed' for update`;
    if (!event || new Date(event.at).getTime()-minutes*60000<=Date.now()) throw new LegalError("Confirme o compromisso e selecione uma antecedência com aviso futuro.");
    if (event.taskId) return;
    const task=await createTask(actor,{title:"Revisar compromisso de Advocacia",dueAt:new Date(event.at).toISOString(),reminderMinutes:minutes,assigneeId:event.assignee ?? undefined,requestId:eventId});
    await tx`update legal_event set task_id=${task.id} where organization_id=${org} and case_id=${caseId} and id=${eventId}`;
    await audit(tx,org,caseId,actor.userId,"reminder",eventId);
  });
}
