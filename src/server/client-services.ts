import { businessTimezone } from "@/server/analytics/period";
import { getBranding } from "@/server/branding";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import type { Deal } from "@/lib/client-services";
import { getSql } from "@/lib/db";
import { canReadContact, nativeVisibility, nativeLinkFilter, taskVisibility } from "@/server/access/scope";
import { proposalsEnabled } from "@/server/proposals/access";
import { portalEnabled } from "@/server/customer-portal/access";
import { canManagePortal } from "@/server/customer-portal/staff";
import { tasksEnabled } from "@/server/tasks/access";
import { commerceAdmin, commerceEnabled } from "@/server/commerce-access";
import { asaasEnabled } from "@/server/asaas/access";
import { verticalActive } from "@/server/verticals/access";
import { getContactById } from "@/server/contacts";
import { listBills } from "@/server/commerce/billing";

export async function serviceAccess(actor: SessionContext, id: string) {
  const org = actor.organizationId;
  if (!id || !canUseModule(actor,"contacts") || !canUseModule(actor,"pipeline") || !await canReadContact(actor,id)) return null;
  const contact = await getContactById(org,id);
  if (!contact) return null;
  const full = !needsConversationFilter(actor);
  const inbox = canUseModule(actor,"inbox");
  const [portal,contracts,projects,proposals,tasks] = await Promise.all([
    full && inbox && portalEnabled(org),
    commerceAdmin(actor) && commerceEnabled(org),
    canUseModule(actor,"projects") && verticalActive(org,"projects"),
    canUseModule(actor,"proposals") && proposalsEnabled(org),
    canUseModule(actor,"tasks") && tasksEnabled(org),
  ]);
  const edit = !contact.archivedAt && canUseModule(actor,"pipeline",true);
  return {contact, edit, inbox, portal, projects, contracts, proposals, tasks,
    share: edit && portal && canManagePortal(actor),
    createProposal: proposals && canUseModule(actor,"proposals",true) && !contact.archivedAt,
    createTask: tasks && canUseModule(actor,"tasks",true) && !contact.archivedAt,
    finance: full && canUseModule(actor,"finance") && asaasEnabled(),
    calendar: canUseModule(actor,"calendar"), results: canUseModule(actor,"results") };
}

type RecordRef = { id:string; deal:string; title:string };
type Stage = RecordRef & { done:boolean; due:string|null; project:string; projectId:string };
type Plan = RecordRef & { date:Date|null; owner:string|null };
type Task = RecordRef & { date:Date|null; status:string };
type Event = RecordRef & { date:Date; kind:string };
type Contract = {id:string;deal:string|null;title:string;state:string;end:string};
type Payment = RecordRef & { paidAt?:string|null; date:string; amount:number; status:string };
type Suggestion = RecordRef & {reason:string};
const payments: Record<string,string> = {RECEIVED:"Paga",CONFIRMED:"Paga",RECEIVED_IN_CASH:"Paga",PENDING:"Pendente",OVERDUE:"Vencida",REFUNDED:"Estornada",REFUND_REQUESTED:"Estorno solicitado",REFUND_IN_PROGRESS:"Em estorno",CHARGEBACK_REQUESTED:"Contestada"};

export async function serviceOverview(actor: SessionContext, id: string) {
  const access = await serviceAccess(actor,id);
  if (!access) return null;
  const org = actor.organizationId, db = getSql();
  const [{currency},tz]=await Promise.all([getBranding(org),businessTimezone(org)]);
  const deals = await db<Deal[]>`select l.id,coalesce(l.deal_title,l.service_name,'Negociação principal') title,
     l.service_name service, s.kind,s.name stage,l.deal_cycle cycle,l.amount_cents amount,coalesce(l.currency,${currency}) currency,
     l.created_at at time zone 'UTC' created,l.service_state state,l.portal_shared shared,u.name owner
    from lead l join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
    left join member m on m.organization_id=l.organization_id and m.id=coalesce(l.deal_owner_id,l.next_owner)
    left join "user" u on u.id=m.user_id
    where l.organization_id=${org} and l.contact_id=${id} and l.removed_from_funnel_at is null
    order by l.created_at desc,l.id`;
  const ids = db.array(deals.map(d => d.id));
  const [proposals,projects,contracts,charges,bills,tasks,actions,requests,activity,suggestions,subscriptions,bookings,chat] = await Promise.all([
    access.proposals ? db<(RecordRef & {status:string;date:Date;amount:number})[]>`
      select id,lead_id deal,title,status,created_at date,total_cents amount from crm_proposal
      where organization_id=${org} and contact_id=${id} and lead_id=any(${ids}::text[]) order by created_at desc` : [],
    access.projects ? db<Stage[]>`select p.id as "projectId",p.title project,c.lead_id deal,m.id,coalesce(m.title,p.title) title,
      coalesce(m.done,p.state='done') done,coalesce(m.due_date,p.due_date)::text due
      from agency_project p join crm_proposal c on p.organization_id=c.organization_id and c.id=p.proposal_id
      left join project_milestone m on m.organization_id=p.organization_id and m.project_id=p.id
      where p.organization_id=${org} and c.contact_id=${id} and c.lead_id=any(${ids}::text[])
      order by p.created_at desc,p.id,m.position,m.id` : [],
    access.contracts ? db<Contract[]>`select id,lead_id deal,snapshot->>'name' title,state,(ends_on-1)::text as "end"
      from commerce_contract where organization_id=${org} and contact_id=${id} order by starts_on desc` : [],
    access.finance ? db<Payment[]>`select id,lead_id deal,description title,amount_cents amount,due_date date,payment_status status,
      (payment_confirmed_at at time zone ${tz})::date::text as "paidAt"
      from asaas_charge where organization_id=${org} and lead_id=any(${ids}::text[]) and create_state='ready'
      and environment='production' and payment_status is distinct from 'DELETED' order by due_date desc` : [],
    access.contracts ? listBills(org,id) : [],
    access.tasks ? db<Task[]>`select t.id,l.id deal,t.title,t.status,t.due_at date from crm_task t
      join lead l on l.organization_id=t.organization_id and t.links @> jsonb_build_array(jsonb_build_object('kind','lead','id',l.id))
      where t.organization_id=${org} and l.contact_id=${id} and l.id=any(${ids}::text[]) ${taskVisibility(db,actor)}
      order by t.status='open' desc,t.due_at,t.id` : [],
    db<Plan[]>`select a.id,a.lead_id deal,a.next_action title,a.next_due at time zone 'UTC' date,u.name owner
      from lead_open_action a left join member m on m.organization_id=a.organization_id and a.next_owner=m.id
      left join "user" u on u.id=m.user_id where a.organization_id=${org} and a.contact_id=${id}
      and a.lead_id=any(${ids}::text[]) order by a.next_due nulls last,a.id`,
    access.portal ? db<Event[]>`select id,title,lead_id deal,created_at date,status kind from customer_portal_request
      where organization_id=${org} and contact_id=${id} and lead_id=any(${ids}::text[]) order by created_at desc` : [],
    db<Event[]>`select a.id,l.id deal,a.body title,a.kind,a.created_at at time zone 'UTC' date from lead_activity a
      join lead l on l.id=a.lead_id where l.organization_id=${org} and l.contact_id=${id} and l.id=any(${ids}::text[])
      order by a.created_at desc limit 150`,
    access.inbox ? db<Suggestion[]>`select s.id,s.lead_id deal,s.reason,coalesce(s.next_action,'Revisar etapa') title
      from funnel_ai_suggestion s join lead l on l.organization_id=s.organization_id and l.id=s.lead_id
      join conversation v on v.id=s.conversation_id and v.organization_id=s.organization_id and v.contact_id=l.contact_id
      where s.organization_id=${org} and l.contact_id=${id} and s.lead_id=any(${ids}::text[]) and s.state='pending'
      and s.from_stage=l.stage_id and not v.is_test ${nativeVisibility(db,actor,"v")} order by s.created_at desc` : [],
    access.finance ? db<(RecordRef & {state:string})[]>`select id,lead_id deal,description title,state from recurring_billing
      where organization_id=${org} and lead_id=any(${ids}::text[]) and environment='production' order by created_at desc` : [],
    access.calendar ? db<(RecordRef & {date:Date})[]>`select b.id,b.lead_id deal,coalesce(nullif(b.title,''),'Reunião') title,
      b.scheduled_at at time zone 'UTC' date from booking b where b.organization_id=${org} and b.contact_id=${id}
      and b.kind='session' and not b.is_test and b.status='agendada' and b.lead_id=any(${ids}::text[])
      ${nativeLinkFilter(db,actor,"booking","b")} order by b.scheduled_at` : [],
    access.inbox ? db`select v.id from conversation v where v.organization_id=${org} and v.contact_id=${id}
      and not v.is_test ${nativeVisibility(db,actor,"v")} limit 1` : [],
  ]);
  const invoices: Payment[] = charges.map(c => ({...c,status:payments[c.status] ?? "Em análise"}));
  for (const bill of bills) {
    const deal = contracts.find(c => c.id === bill.contractId)?.deal;
    if (deal && deals.some(d=>d.id===deal)) invoices.push({id:bill.id,deal,title:bill.title,date:bill.date,amount:bill.amount,status:bill.status});
  }
  invoices.sort((a,b)=>b.date.localeCompare(a.date));
  // Drizzle configures raw timestamptz parsers on the shared postgres.js client.
  // Normalize results before sorting, formatting or passing them to client components.
  const dated = <T extends {date:Date}>(row:T) => ({...row,date:new Date(row.date)});
  const optional = <T extends {date:Date|null}>(row:T) => ({...row,date:row.date===null?null:new Date(row.date)});
  return { access, deals:deals.map(d=>({...d,created:new Date(d.created)})), tz,
    proposals:proposals.map(row=>dated(row)), projects, contracts, invoices,
    tasks:tasks.map(row=>optional(row)), actions:actions.map(row=>optional(row)), requests:requests.map(row=>dated(row)),
    activity:activity.map(row=>dated(row)), suggestions, subscriptions, bookings:bookings.map(row=>dated(row)), chat:!!chat.length };

}
