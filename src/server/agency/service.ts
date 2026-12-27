import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { todayInTz } from "@/lib/time/slots";
import { taskVisibility } from "@/server/access/scope";
import { businessTimezone } from "@/server/analytics/period";

export const agencyContactRoles = { main: "Responsável principal", approval: "Aprovação", finance: "Financeiro" } as const;
export const agencyProjectStates = { planned: "Planejado", active: "Em andamento", done: "Concluído", paused: "Pausado" } as const;
export const agencyDeliveryStates = { draft: "Rascunho", review: "Em aprovação", approved: "Aprovada", changes: "Ajustes solicitados" } as const;

export type ContactRole = keyof typeof agencyContactRoles;
export type ProjectState = keyof typeof agencyProjectStates;
type DeliveryState = keyof typeof agencyDeliveryStates;
type ContractState = "active" | "ended";
type Account = { id: string; name: string; brand: string; channels: string; projects: number; reviews: number; overdue: number; changes: number; renewals:number };
type Contact = { id: string; name: string; role: ContactRole };
type Project = { id: string; title: string; summary: string; due: string | null; state: ProjectState; published: boolean };
type Delivery = { id: string; projectId: string; title: string; description: string; artifactUrl: string | null; due: string | null; state: DeliveryState; note: string; reviewer: string | null };
type Contract = { id: string; title: string; scope: string; monthlyCents: number | null; starts: string; renews: string | null; state: ContractState; proposalId: string | null; recurringId: string | null; recurringState: string | null; recurringEnvironment: string | null };
type Request = { id: string; title: string; state: string; name: string; hasTask: boolean; taskId: string | null };
type ProposalOption = { id: string; title: string; name: string };
type RecurringOption = { id: string; title: string; environment: string };

export async function agencyEnabled(org: string) {
  const [row] = await getSql()`select 1 from settings_module where organization_id=${org} and module='agency'`;
  return !!row;
}

export const accountPageSize = 30;
export type AgencyFilter = "todas" | "atrasos" | "aprovacoes" | "ajustes" | "renovacoes";

export async function agencyOverview(org: string, search: string, finance: boolean, filter:AgencyFilter="todas", page=1) {
  const db = getSql();
  const today = todayInTz(new Date(),await businessTimezone(org));
  const filterSql = {
    todas: db``,
    atrasos: db`where overdue>0`,
    aprovacoes: db`where reviews>0`,
    ajustes: db`where changes>0`,
    renovacoes: db`where renewals>0`,
  }[filter];
  const [accounts, [metrics], renewals, approvals] = await Promise.all([
    db<Account[]>`with accounts as (select a.id,a.name,a.brand,a.channels,
      (select count(*)::int from agency_project p where p.organization_id=a.organization_id and p.account_id=a.id) as projects,
      (select count(*)::int from agency_contract v where v.organization_id=a.organization_id and v.account_id=a.id
        and v.state='active' and v.renews_on<=${today}::date+30) as renewals,
      counts.reviews,counts.changes,counts.overdue
      from agency_account a
      cross join lateral (select count(*) filter(where d.state='review')::int as reviews,
        count(*) filter(where d.state='changes')::int as changes,
        count(*) filter(where d.state<>'approved' and d.due_date<${today}::date)::int as overdue
        from agency_project p join agency_delivery d on d.organization_id=p.organization_id and d.project_id=p.id
        where p.organization_id=a.organization_id and p.account_id=a.id) counts
      where a.organization_id=${org}
      and (${!search} or strpos(lower(concat_ws(' ',a.name,a.brand,a.channels)),lower(${search}))>0
        or exists(select 1 from agency_project p where p.organization_id=a.organization_id and p.account_id=a.id
          and strpos(lower(p.title),lower(${search}))>0)))
      select * from accounts ${filterSql} order by name,id limit ${accountPageSize+1} offset ${(page-1)*accountPageSize}`,
    db<{ overdue: number; reviews: number; monthly: string; renewals: number }[]>`select
      (select count(*)::int from agency_delivery where organization_id=${org} and due_date<${today}::date and state<>'approved') as overdue,
      (select count(*)::int from agency_delivery where organization_id=${org} and state='review') as reviews,
      (select count(*)::int from agency_contract where organization_id=${org} and state='active' and renews_on<=${today}::date+30) as renewals,
      (select coalesce(sum(monthly_cents),0)::text from agency_contract where organization_id=${org} and ${finance}
        and state='active' and starts_on<=${today}::date) as monthly`,
    db<{ id: string; contract: string; name: string; title: string; day: string }[]>`select a.id,v.id as contract,a.name,v.title,v.renews_on::text as day
      from agency_contract v join agency_account a on a.organization_id=v.organization_id and a.id=v.account_id
      where v.organization_id=${org} and v.state='active' and v.renews_on<=${today}::date+30
      order by v.renews_on,v.id limit 20`,
    db<{ id: string; delivery: string; name: string; title: string; project: string; due: string | null }[]>`select a.id,d.id as delivery,a.name,d.title,p.title as project,d.due_date::text as due
      from agency_delivery d join agency_project p on p.organization_id=d.organization_id and p.id=d.project_id
      join agency_account a on a.organization_id=p.organization_id and a.id=p.account_id
      where a.organization_id=${org} and d.state='review' order by d.due_date asc nulls last,d.created_at limit 20`,
  ]);
  return { accounts, metrics, renewals, approvals, today };
}

export async function agencyAccount(viewer: SessionContext, id: string, permissions: { finance: boolean; proposals: boolean; requests: boolean; contacts: boolean }, search = "") {
  const org = viewer.organizationId;
  const db = getSql();
  const [account] = await db<Pick<Account, "id" | "name" | "brand" | "channels">[]>`
    select id,name,brand,channels from agency_account where organization_id=${org} and id=${id}`;
  if (!account) return null;

  const [contacts, options, projects, deliveries, contracts, requests, proposals, recurring] = await Promise.all([
    permissions.contacts ? db<Contact[]>`select c.id,c.name,ac.role from agency_contact ac join contact c
      on c.organization_id=ac.organization_id and c.id=ac.contact_id and c.archived_at is null
      where ac.organization_id=${org} and ac.account_id=${id} order by c.name,c.id` : [],
    permissions.contacts ? db<{ id: string; name: string; phone: string | null }[]>`select c.id,c.name,c.phone from contact c
      where c.organization_id=${org} and c.archived_at is null and
        not exists(select 1 from conversation t where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test) and
        (${!search} or strpos(lower(c.name),lower(${search}))>0 or strpos(coalesce(c.phone,''),${search})>0)
      order by c.name,c.id limit 100` : [],
    db<Project[]>`select id,title,summary,due_date::text as due,state,published from agency_project
      where organization_id=${org} and account_id=${id} order by state='done',due_date asc nulls last,created_at desc`,
    db<Delivery[]>`select d.id,d.project_id as "projectId",d.title,d.description,d.artifact_url as "artifactUrl",
      d.due_date::text as due,d.state,d.review_note as note,case when ${permissions.contacts} then c.name end as reviewer
      from agency_delivery d join agency_project p on p.organization_id=d.organization_id and p.id=d.project_id
      left join contact c on c.organization_id=d.organization_id and c.id=d.reviewer_contact_id
      where d.organization_id=${org} and p.account_id=${id} order by d.created_at desc`,
    db<Contract[]>`select v.id,v.title,v.scope,case when ${permissions.finance} then v.monthly_cents end as "monthlyCents",
      v.starts_on::text as starts,v.renews_on::text as renews,v.state,
      case when ${permissions.proposals} then v.proposal_id end as "proposalId",
      case when ${permissions.finance} then v.recurring_id end as "recurringId",
      case when ${permissions.finance} then b.state end as "recurringState",
      case when ${permissions.finance} then b.environment end as "recurringEnvironment"
      from agency_contract v left join recurring_billing b on b.organization_id=v.organization_id and b.id=v.recurring_id
      where v.organization_id=${org} and v.account_id=${id} order by v.state='ended',v.renews_on asc nulls last`,
    // A conversão é única, mas o identificador só pode sair para quem pode abrir a tarefa.
    permissions.requests ? db<Request[]>`select r.id,r.title,r.status as state,c.name,r.task_id is not null as "hasTask",
      ${canUseModule(viewer,"tasks") ? db`(select t.id from crm_task t
        join member m on m.organization_id=t.organization_id and m.user_id=${viewer.userId}
        join settings_module sm on sm.organization_id=t.organization_id and sm.module='tasks'
        where t.organization_id=r.organization_id and t.id=r.task_id
          and (t.creator_id=m.id or t.assignee_id=m.id or m.id=any(t.coassignee_ids) or m.id=any(t.participant_ids)
            or exists(select 1 from crm_task parent where parent.organization_id=t.organization_id and parent.id=t.parent_id
              and (parent.creator_id=m.id or parent.assignee_id=m.id or m.id=any(parent.coassignee_ids) or m.id=any(parent.participant_ids))))
          ${taskVisibility(db,viewer)})` : db`null`} as "taskId"
      from customer_portal_request r join agency_contact ac on ac.organization_id=r.organization_id and ac.contact_id=r.contact_id
      join contact c on c.organization_id=r.organization_id and c.id=r.contact_id and c.archived_at is null
      where r.organization_id=${org} and ac.account_id=${id} order by r.updated_at desc limit 50` : [],
    permissions.proposals ? db<ProposalOption[]>`select p.id,p.title,c.name from crm_proposal p
      join agency_contact ac on ac.organization_id=p.organization_id and ac.contact_id=p.contact_id
      join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
      where p.organization_id=${org} and ac.account_id=${id} order by p.created_at desc limit 60` : [],
    permissions.finance ? db<RecurringOption[]>`select b.id,b.description as title,b.environment from recurring_billing b
      join lead l on l.organization_id=b.organization_id and l.id=b.lead_id
      join contact c on c.organization_id=l.organization_id and c.id=l.contact_id and c.archived_at is null
      join agency_contact ac on ac.organization_id=l.organization_id and ac.contact_id=l.contact_id
      where b.organization_id=${org} and ac.account_id=${id} and b.provider_id is not null
      order by b.created_at desc limit 60` : [],
  ]);
  return { account, contacts, options, projects, deliveries, contracts, requests, proposals, recurring };
}

export async function agencyPortalView(org: string, contactId: string) {
  const db = getSql();
  const [projects, deliveries, milestones] = await Promise.all([
    db<(Project & { account: string; canApprove: boolean })[]>`
      select p.id,p.title,p.summary,p.due_date::text as due,p.state,p.published,a.name as account,
        ac.role in ('main','approval') as "canApprove"
      from agency_project p join agency_account a on a.organization_id=p.organization_id and a.id=p.account_id
      join agency_contact ac on ac.organization_id=p.organization_id and ac.account_id=p.account_id and ac.contact_id=${contactId}
      join contact c on c.organization_id=ac.organization_id and c.id=ac.contact_id and c.archived_at is null
      join lateral (select 1 from settings_module m where m.organization_id=p.organization_id and m.module in ('agency','projects') limit 1) m on true
      where p.organization_id=${org} and p.published order by p.state='done',p.due_date asc nulls last,p.created_at desc limit 100`,
    db<Omit<Delivery, "reviewer">[]>`
      select d.id,d.project_id as "projectId",d.title,d.description,d.artifact_url as "artifactUrl",d.due_date::text as due,
        d.state,case when d.state='changes' then d.review_note else '' end as note
      from agency_delivery d join agency_project p on p.organization_id=d.organization_id and p.id=d.project_id and p.published
      join agency_contact ac on ac.organization_id=p.organization_id and ac.account_id=p.account_id and ac.contact_id=${contactId}
      join contact c on c.organization_id=ac.organization_id and c.id=ac.contact_id and c.archived_at is null
      join lateral (select 1 from settings_module m where m.organization_id=p.organization_id and m.module in ('agency','projects') limit 1) m on true
      where p.organization_id=${org} and d.state<>'draft' order by d.created_at desc limit 200`,
    db<{projectId:string;total:number;done:number}[]>`select p.id as "projectId",count(*)::int total,count(*) filter(where step.done)::int done
      from project_milestone step join agency_project p on p.organization_id=step.organization_id and p.id=step.project_id and p.published
      join agency_contact ac on ac.organization_id=p.organization_id and ac.account_id=p.account_id and ac.contact_id=${contactId}
      join contact c on c.organization_id=ac.organization_id and c.id=ac.contact_id and c.archived_at is null
      where p.organization_id=${org} and exists(select 1 from settings_module m where m.organization_id=p.organization_id and m.module='projects')
      group by p.id`,
  ]);
  return projects.map(project => ({ ...project, progress:milestones.find(step=>step.projectId===project.id),deliveries: deliveries.filter(item => item.projectId === project.id) }));
}

export async function agencyPortalAccess(org: string, contactId: string) {
  const [row] = await getSql()`select 1 from agency_contact ac
    join contact c on c.organization_id=ac.organization_id and c.id=ac.contact_id and c.archived_at is null
    join lateral (select 1 from settings_module m where m.organization_id=ac.organization_id and m.module in ('agency','projects') limit 1) m on true
    where ac.organization_id=${org} and ac.contact_id=${contactId}
      and exists(select 1 from agency_project p where p.organization_id=ac.organization_id and p.account_id=ac.account_id and p.published)
    limit 1`;
  return !!row;
}

export async function reviewAgencyDelivery(org: string, contactId: string, deliveryId: string, decision: "approved" | "changes", note: string) {
  const [row] = await getSql()`
    update agency_delivery d set state=${decision},review_note=${note},reviewed_at=now(),reviewer_contact_id=${contactId}
    where d.organization_id=${org} and d.id=${deliveryId} and d.state='review' and exists (
      select 1 from agency_project p join agency_contact ac
        on ac.organization_id=p.organization_id and ac.account_id=p.account_id and ac.contact_id=${contactId}
      join contact c on c.organization_id=ac.organization_id and c.id=ac.contact_id and c.archived_at is null
      join lateral (select 1 from settings_module m where m.organization_id=p.organization_id and m.module in ('agency','projects') limit 1) m on true
      where p.organization_id=d.organization_id and p.id=d.project_id and p.published and ac.role in ('main','approval')
    ) returning d.id`;
  return !!row;
}
