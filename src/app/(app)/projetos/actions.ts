"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { notFound } from "next/navigation";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { nativeLinkFilter } from "@/server/access/scope";
import { requireVertical } from "@/server/verticals/access";
import { maintenancePeriod } from "@/server/projects/service";
import { tasksEnabled } from "@/server/tasks/access";
import { moveProjectTask } from "@/server/tasks/service";
import { TaskError } from "@/server/tasks/model";
import { TaskLinkError } from "@/server/tasks/sources";
import { proposalsEnabled } from "@/server/proposals/access";
import { deliveryRevision, reviseDelivery } from "@/server/agency/delivery";
import { portalEnabled } from "@/server/customer-portal/access";
import type { ActionFeedback } from "@/components/automation/action-form";

const title=z.string().trim().min(1).max(140);
const body=z.string().trim().max(4000).default("");
const uuid=z.uuid();
const maybe=z.union([uuid,z.literal("")]).default("").transform(v=>v || null);
const date=z.union([z.iso.date(),z.literal("")]).default("").transform(v=>v || null);
const optionalRef=z.string().trim().max(150).default("").transform(v=>v || null);
const url=z.string().trim().max(2048).default("").refine(value=>{
  if (!value) return true;
  try {const u=new URL(value);return u.protocol==="https:" && !u.username && !u.password;} catch {return false;}
}).transform(value=>value || null);
const base={project:uuid};
const schema=z.discriminatedUnion("op",[
  z.object({op:z.literal("create"),title,body,date,account:maybe,company:z.string().trim().max(140).default(""),contact:optionalRef,owner:optionalRef,template:maybe,proposal:maybe}),
  z.object({op:z.literal("edit"),...base,title,body,date,owner:optionalRef,state:z.enum(["planned","active","paused","done"]),published:z.enum(["yes","no"])}),
  z.object({op:z.literal("template"),title,body:z.string().trim().min(1).max(3000)}),
  z.object({op:z.literal("applyTemplate"),...base,template:uuid}),
  z.object({op:z.literal("milestone"),...base,title,date}),
  z.object({op:z.literal("milestoneState"),...base,milestone:uuid,done:z.enum(["yes","no"])}),
  z.object({op:z.literal("contact"),...base,contact:z.string().trim().min(1).max(150),role:z.enum(["main","approval","finance"])}),
  z.object({op:z.literal("delivery"),...base,title,body,date,url}),
  z.object({op:z.literal("review"),...base,delivery:uuid}),
  deliveryRevision,
  z.object({op:z.literal("maintenance"),...base,adjustments:z.coerce.number().int().min(0).max(500),pages:z.coerce.number().int().min(0).max(500)}),
  z.object({op:z.literal("maintenanceUse"),...base,request:uuid,kind:z.enum(["adjustment","page"])}),
  z.object({op:z.literal("entry"),...base,kind:z.enum(["note","link","time","cost"]),title,body,url,date,
    quantity:z.string().trim().max(15).default(""),billable:z.literal("yes").optional()}),
]);

const success = {notice:"Alteração salva."};
const error = (message:string) => ({error:message});

export async function projectAction(_:ActionFeedback,form:FormData):Promise<ActionFeedback & {project?:string}> {
  const s=await requireVertical("projects",true);
  const parsed=schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return error("Confira os campos informados. Use links HTTPS.");
  const e=parsed.data, org=s.organizationId, pg=getSql();
  if (e.op==="contact" || (e.op==="create" && (e.contact || !e.account) && !e.proposal)) {
    if (!canUseModule(s,"contacts",true)) notFound();
  }
  if (e.op==="entry" && e.kind==="cost" && !canUseModule(s,"finance",true)) notFound();
  if (e.op==="create" && e.proposal && (!canUseModule(s,"proposals") || !await proposalsEnabled(org))) notFound();

  if (e.op==="maintenanceUse" && (!canUseModule(s,"inbox",true) || !await portalEnabled(org))) notFound();
  if (e.op==="review" && !await portalEnabled(org)) return error("Ative o portal do cliente para solicitar a aprovação.");
  const month=e.op==="maintenanceUse" ? await maintenancePeriod(org) : null;
  const result=await pg.begin(async tx=>{
    const event=(project:string,title:string,body="")=>tx`insert into project_entry(organization_id,project_id,actor_id,kind,title,body)
      values(${org},${project},${s.userId},'event',${title},${body})`;
    const template=async (project:string,id:string)=>{
      const rows=await tx`insert into project_milestone(organization_id,project_id,title,position)
        select x.organization_id,${project},v.title,coalesce((select max(m.position) from project_milestone m where m.organization_id=x.organization_id and m.project_id=${project}),0)+v.pos
        from project_template x cross join unnest(x.milestones) with ordinality v(title,pos)
        where x.organization_id=${org} and x.id=${id}
          and not exists(select 1 from project_milestone m where m.organization_id=x.organization_id and m.project_id=${project} and lower(m.title)=lower(v.title))
        returning id`;
      if (rows.length) await event(project,"Modelo aplicado",rows.length+" etapas adicionadas");
      return rows.length;
    };
    if (e.op==="template") {
      const names=e.body.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
      const distinct=[...new Map(names.map(line=>[line.toLowerCase(),line])).values()];
      if (!distinct.length || distinct.length>30 || distinct.some(line=>line.length>140)) return error("Informe até 30 etapas de até 140 caracteres, uma por linha.");
      await tx`insert into project_template(organization_id,name,milestones) values(${org},${e.title},${tx.array(distinct)}::text[])`;
      return success;
    }
    if (e.op==="create" || e.op==="edit") {
      if (e.owner && !(await tx`select 1 from member where organization_id=${org} and id=${e.owner}`).length)
        return error("Selecione um responsável da equipe.");
    }
    if (e.op==="create") {
      if (e.proposal) {
        const [proposal]=await tx`select id from crm_proposal where organization_id=${org} and id=${e.proposal} and status='accepted' for update`;
        if (!proposal) return error("A proposta precisa estar aceita.");
        const [existing]=await tx`select id from agency_project where organization_id=${org} and proposal_id=${e.proposal}`;
        if (existing) return {...success,project:String(existing.id)};
      }
      const [contact]=e.proposal
        ? await tx`select c.id,c.name from crm_proposal p join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
          where p.organization_id=${org} and p.id=${e.proposal} ${nativeLinkFilter(tx,s,"contact","c")}`
        : e.contact ? await tx`select c.id,c.name from contact c where c.organization_id=${org} and c.id=${e.contact} and c.archived_at is null
          and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
          ${nativeLinkFilter(tx,s,"contact","c")}` : [];
      if ((e.contact || e.proposal) && !contact) return error("Selecione um contato ativo.");
      if (e.template && !(await tx`select 1 from project_template where organization_id=${org} and id=${e.template}`).length)
        return error("O modelo escolhido está indisponível.");
      let account=e.account;
      if (account) {
        const [valid]=await tx`select 1 from agency_account where organization_id=${org} and id=${account}`;
        if (!valid) return error("Selecione uma conta disponível.");
        if (e.proposal && !(await tx`select 1 from agency_contact where organization_id=${org} and account_id=${account} and contact_id=${contact!.id}`).length)
          return error("A conta escolhida precisa estar vinculada ao contato da proposta.");
      } else {
        const company=e.company || (contact ? String(contact.name).slice(0,140) : "");
        if (!company || !contact) return error("Selecione uma conta ou escolha o contato para criar uma.");
        const [row]=await tx`insert into agency_account(organization_id,name) values(${org},${company})
          on conflict do nothing returning id`;
        if (!row) return error("Já existe uma conta com esse nome. Selecione a conta na lista.");
        account=String(row.id);
      }
      if (contact) await tx`insert into agency_contact(organization_id,account_id,contact_id,role)
        values(${org},${account},${contact.id},'main') on conflict do nothing`;
      const [project]=await tx`insert into agency_project(organization_id,account_id,title,summary,due_date,owner_id,proposal_id)
        values(${org},${account},${e.title},${e.body},${e.date},${e.owner},${e.proposal}) returning id`;
      const id=String(project!.id);
      await event(id,"Projeto criado");
      if (e.template) await template(id,e.template);
      return {...success,project:id};
    }
    const [project]=await tx`select id,published,account_id, state from agency_project where organization_id=${org} and id=${e.project} for update`;
    if (!project) return error("Projeto indisponível.");
    switch (e.op) {
      case "edit":
        await tx`update agency_project set title=${e.title},summary=${e.body},due_date=${e.date},owner_id=${e.owner},
          state=${e.state},published=${e.published==="yes"} where organization_id=${org} and id=${e.project}`;
        await event(e.project,"Dados do projeto atualizados",e.published==="yes" ? "Compartilhado no portal" : "Visível à equipe");
        break;
      case "applyTemplate":
        if (!await template(e.project,e.template)) return error("Não há etapas novas para aplicar neste projeto.");
        break;
      case "milestone":
        await tx`insert into project_milestone(organization_id,project_id,title,due_date,position)
          values(${org},${e.project},${e.title},${e.date},coalesce((select max(position) from project_milestone
            where organization_id=${org} and project_id=${e.project}),0)+1)`;
        await event(e.project,"Etapa criada",e.title);
        break;
      case "milestoneState": {
        const [row]=await tx`update project_milestone set done=${e.done==="yes"} where organization_id=${org}
          and project_id=${e.project} and id=${e.milestone} and done is distinct from ${e.done==="yes"} returning title`;
        if (row) await event(e.project,e.done==="yes"?"Etapa concluída":"Etapa reaberta",String(row.title));
        break;
      }
      case "contact": {
        const [row]=await tx`insert into agency_contact(organization_id,account_id,contact_id,role)
          select organization_id,${project.account_id},id,${e.role} from contact c where c.organization_id=${org} and c.id=${e.contact} and c.archived_at is null
          ${nativeLinkFilter(tx,s,"contact","c")}
            and not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
          on conflict(organization_id,account_id,contact_id) do update set role=excluded.role returning contact_id`;
        if (!row) return error("Contato indisponível.");
        await event(e.project,"Vínculo da conta atualizado");
        break;
      }
      case "delivery":
        await tx`insert into agency_delivery(organization_id,project_id,title,description,artifact_url,due_date)
          values(${org},${e.project},${e.title},${e.body},${e.url},${e.date})`;
        await event(e.project,"Entrega criada",e.title);
        break;
      case "reviseDelivery": {
        const response = await reviseDelivery(tx, org, String(project.account_id), e);
        if (response.error) return response;
        await event(e.project, e.previous==="changes" ? "Entrega reenviada para aprovação" : "Rascunho atualizado", e.title);
        break;
      }
      case "review": {
        const [row]=await tx`update agency_delivery d set state='review',submitted_at=now() where d.organization_id=${org}
          and d.project_id=${e.project} and d.id=${e.delivery} and d.state='draft' and ${project.published}
          and exists(select 1 from agency_contact ac join contact c on c.organization_id=ac.organization_id and c.id=ac.contact_id and c.archived_at is null
            where ac.organization_id=d.organization_id and ac.account_id=${project.account_id} and ac.role in ('main','approval')) returning title`;
        if (!row) return error("Compartilhe o projeto e vincule um contato para aprovar a entrega.");
        await event(e.project,"Entrega enviada para aprovação",String(row.title));
        break;
      }
      case "maintenance":
        await tx`insert into project_maintenance(organization_id,account_id,adjustments,pages)
          values(${org},${project.account_id},${e.adjustments},${e.pages})
          on conflict(organization_id,account_id) do update set adjustments=excluded.adjustments,pages=excluded.pages`;
        await event(e.project,"Cotas da conta atualizadas");
        break;
      case "maintenanceUse": {
        const [plan]=await tx`select adjustments,pages from project_maintenance where organization_id=${org} and account_id=${project.account_id} for update`;
        if (!plan) return error("Configure as cotas mensais primeiro.");
        const [usage]=await tx`select count(*)::int total from project_maintenance_use where organization_id=${org}
          and account_id=${project.account_id} and period=${month} and kind=${e.kind}`;
        if (Number(usage?.total ?? 0)>=Number(e.kind==="page"?plan.pages:plan.adjustments)) return error("Cota mensal esgotada para este tipo de demanda.");
        const [used]=await tx`insert into project_maintenance_use(organization_id,account_id,request_id,project_id,period,kind)
          select r.organization_id,ac.account_id,r.id,${e.project},${month},${e.kind}
          from customer_portal_request r join agency_contact ac on ac.organization_id=r.organization_id and ac.contact_id=r.contact_id
          where r.organization_id=${org} and r.id=${e.request} and ac.account_id=${project.account_id} and r.status<>'resolved'
          on conflict do nothing returning request_id`;
        if (!used) return error("A demanda está indisponível ou já foi contabilizada.");
        await event(e.project,"Demanda de manutenção vinculada");
        break;
      }
      case "entry": {
        if (e.kind==="link" && !e.url) return error("Informe o endereço HTTPS.");
        const counted=e.kind==="time" || e.kind==="cost";
        const quantity=e.kind==="cost" && /^\d{1,7}(?:[,.]\d{1,2})?$/.test(e.quantity)
          ? Math.round(Number(e.quantity.replace(",","."))*100)
          : e.kind==="time" && /^\d{1,4}$/.test(e.quantity) ? Number(e.quantity) : null;
        if (counted && (!quantity || !e.date)) return error("Informe uma data e uma quantidade válida.");
        await tx`insert into project_entry(organization_id,project_id,actor_id,kind,title,body,url,entry_date,quantity,billable)
          values(${org},${e.project},${s.userId},${e.kind},${e.title},${e.body},
            ${e.kind==="link"?e.url:null},${counted?e.date:null},${quantity},${e.kind==="time" && e.billable==="yes"})`;
        break;
      }
    }
    return success;
  });
  if ("notice" in result) {
    for (const path of ["/projetos","/agencias","/portal","/meu-dia","/agenda","/inbox"]) revalidatePath(path);
  }
  return result;
}

const taskMove = z.object({
  project: z.uuid(), task: z.uuid(), milestone: z.uuid().nullable(), revision: z.number().int().positive(),
}).strict();

export async function moveTaskBetweenStages(data: z.infer<typeof taskMove>): Promise<ActionFeedback> {
  const session = await requireVertical("projects", true);
  if (!canUseModule(session, "tasks", true) || !await tasksEnabled(session.organizationId)) notFound();
  const parsed = taskMove.safeParse(data);
  if (!parsed.success) return error("Confira a tarefa e a etapa selecionadas.");
  const { project, task, milestone, revision } = parsed.data;
  try {
    await moveProjectTask(session, task, project, milestone, revision);
  } catch (failure) {
    if (failure instanceof TaskError || failure instanceof TaskLinkError) return error(failure.message);
    throw failure;
  }
  revalidatePath("/projetos");
  revalidatePath("/tarefas");
  return { notice: "Tarefa movida." };
}
