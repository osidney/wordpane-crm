import { todayInTz } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { nativeLinkFilter, nativeVisibility, taskVisibility } from "@/server/access/scope";
import { proposalsEnabled } from "@/server/proposals/access";
import { portalEnabled } from "@/server/customer-portal/access";
import { tasksEnabled } from "@/server/tasks/access";
import { agencyProjectStates, agencyDeliveryStates, type ContactRole } from "@/server/agency/service";

export type Project = {
  id:string; accountId:string; account:string; title:string; summary:string; due:string|null;
  state:keyof typeof agencyProjectStates; ownerId:string|null; owner:string|null; published:boolean;
  proposalId:string|null; billingLead:string|null;
};

export const projectPageSize = 30;
export type ProjectFilter = Project["state"] | "late" | "all";

export async function projectList(s:SessionContext, search:string, id?:string,
  filter?: {state:ProjectFilter;today:string;page:number}) {
  const db = getSql();
  return db<Project[]>`select p.id,p.account_id as "accountId",a.name account,p.title,p.summary,
    p.due_date::text due,p.state,p.owner_id as "ownerId",u.name owner,p.published,
    p.proposal_id as "proposalId",coalesce(q.lead_id,f.lead_id) as "billingLead"
    from agency_project p join agency_account a on a.organization_id=p.organization_id and a.id=p.account_id
    left join member m on m.organization_id=p.organization_id and m.id=p.owner_id
    left join "user" u on u.id=m.user_id
    left join crm_proposal q on q.organization_id=p.organization_id and q.id=p.proposal_id
    left join crm_proposal_fulfillment f on f.organization_id=p.organization_id and f.proposal_id=p.proposal_id
    where p.organization_id=${s.organizationId} and (${id ?? null}::uuid is null or p.id=${id ?? null}::uuid)
      and strpos(lower(concat_ws(' ',p.title,a.name,u.name)),lower(${search}))>0
      ${!filter || filter.state==="all" ? db`` : filter.state==="late"
        ? db`and p.state<>'done' and p.due_date<${filter.today}::date` : db`and p.state=${filter.state}`}
    order by p.state='done',p.due_date nulls last,p.created_at desc,p.id
    limit ${filter ? projectPageSize+1 : 150} offset ${filter ? (filter.page-1)*projectPageSize : 0}`;
}

export async function portfolioTotals(org:string,today:string) {
  const [totals] = await getSql()<{active:number;planned:number;done:number;late:number}[]>`
    select count(*) filter(where state='active')::int as active,
      count(*) filter(where state='planned')::int as planned,
      count(*) filter(where state='done')::int as done,
      count(*) filter(where state<>'done' and due_date<${today}::date)::int as late
    from agency_project where organization_id=${org}`;
  return totals;
}

export async function projectOptions(s:SessionContext, proposalId?:string) {
  const db=getSql(), org=s.organizationId;
  const [accounts,contacts,members,templates,proposal] = await Promise.all([
    db<{id:string;name:string}[]>`select id,name from agency_account where organization_id=${org} order by name limit 200`,
    canUseModule(s,"contacts") ? db<{id:string;name:string}[]>`select c.id,c.name from contact c
      where c.organization_id=${org} and c.archived_at is null and not exists(select 1 from conversation t
        where t.organization_id=c.organization_id and t.contact_id=c.id and t.is_test)
      ${nativeLinkFilter(db,s,"contact","c")}
      order by c.name,c.id limit 250` : [],
    db<{id:string;name:string}[]>`select m.id,u.name from member m join "user" u on u.id=m.user_id
      where m.organization_id=${org} order by u.name`,
    db<{id:string;name:string;milestones:string[]}[]>`select id,name,milestones from project_template where organization_id=${org} order by name`,
    proposalId && canUseModule(s,"proposals") && await proposalsEnabled(org)
      ? db<{id:string;title:string;contact:string;name:string;project:string|null}[]>`select p.id,p.title,p.contact_id as contact,c.name,
        (select j.id from agency_project j where j.organization_id=p.organization_id and j.proposal_id=p.id) project
        from crm_proposal p join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
        where p.organization_id=${org} and p.id=${proposalId} and p.status='accepted'
        ${nativeLinkFilter(db,s,"contact","c")}` : [],
  ]);
  return {accounts,contacts,members,templates,proposal:proposal[0] ?? null};
}

type Milestone = {id:string;title:string;due:string|null;done:boolean};
type Entry = {id:string;kind:"event"|"note"|"link"|"time"|"cost";title:string;body:string;url:string|null;date:string|null;quantity:number|null;billable:boolean;actor:string|null;created:Date|string};
type Delivery = {id:string;title:string;description:string;state:keyof typeof agencyDeliveryStates;note:string;url:string|null;due:string|null};
export type ProjectTask = { id: string; title: string; status: "open" | "done"; due: Date | string | null;
  milestone: string | null; revision: number; canManage: boolean; assignees: string[] };

export async function projectDetail(s:SessionContext, project:Project) {
  const db=getSql(), org=s.organizationId, id=project.id;
  const showTasks=canUseModule(s,"tasks") && await tasksEnabled(org);
  const showFinance=canUseModule(s,"finance");
  const [milestones,entries,deliveries,tasks,contacts,totals] = await Promise.all([
    db<Milestone[]>`select id,title,due_date::text due,done from project_milestone where organization_id=${org} and project_id=${id} order by position,id`,
    db<Entry[]>`select e.id,e.kind,e.title,e.body,e.url,e.entry_date::text date,e.quantity,e.billable,u.name actor,e.created_at created
      from project_entry e left join "user" u on u.id=e.actor_id
      where e.organization_id=${org} and e.project_id=${id} and (e.kind<>'cost' or ${showFinance})
      order by e.created_at desc,e.id limit 250`,
    db<Delivery[]>`select id,title,description,state,review_note note,artifact_url url,due_date::text due
      from agency_delivery where organization_id=${org} and project_id=${id} order by created_at desc,id`,
    showTasks ? db<ProjectTask[]>`select t.id,t.title,t.status,t.due_at due,step.id::text milestone,t.revision,
      array(select u.name from member assignee join "user" u on u.id=assignee.user_id
        where assignee.organization_id=t.organization_id
          and (assignee.id=t.assignee_id or assignee.id=any(t.coassignee_ids))
        order by (assignee.id=t.assignee_id) desc nulls last,u.name,assignee.id) as assignees,
      coalesce(t.creator_id=w.id or t.assignee_id=w.id or w.id=any(t.coassignee_ids),false) as "canManage"
      from crm_task t
      join member w on w.organization_id=t.organization_id and w.user_id=${s.userId}
      left join lateral (select x.id from project_milestone x where x.organization_id=t.organization_id and x.project_id=${id}
        and t.links @> jsonb_build_array(jsonb_build_object('kind','projectMilestone','id',x.id::text)) order by x.position,x.id limit 1) step on true
      where t.organization_id=${org} and (step.id is not null or t.links @> jsonb_build_array(jsonb_build_object('kind','project','id',${id}::text)))
        and (t.creator_id=w.id or t.assignee_id=w.id or w.id=any(t.coassignee_ids) or w.id=any(t.participant_ids))
        ${taskVisibility(db,s)}
      order by t.status='done',t.due_at nulls last,t.id` : [],
    canUseModule(s,"contacts") ? db<{id:string;name:string;role:ContactRole;conversation:string|null}[]>`select c.id,c.name,ac.role,
      case when ${canUseModule(s,"inbox")} then (select w.id from conversation w where w.organization_id=c.organization_id
        and w.contact_id=c.id and not w.is_test ${nativeVisibility(db,s,"w")}
        order by last_message_at desc nulls last limit 1) end conversation
      from agency_contact ac join contact c on c.organization_id=ac.organization_id and c.id=ac.contact_id and c.archived_at is null
      where ac.organization_id=${org} and ac.account_id=${project.accountId}
      ${nativeLinkFilter(db,s,"contact","c")} order by c.name,c.id` : [],
    db<{minutes:number;billable:number;cost:number}[]>`select coalesce(sum(quantity) filter(where kind='time'),0)::float8 minutes,
      coalesce(sum(quantity) filter(where kind='time' and billable),0)::float8 billable,
      coalesce(sum(quantity) filter(where kind='cost' and ${showFinance}),0)::float8 cost
      from project_entry where organization_id=${org} and project_id=${id}`,
  ]);
  return {milestones,entries,deliveries,tasks,contacts,showTasks,showFinance,totals:totals[0]};
}

export async function maintenancePeriod(org:string) {
  return todayInTz(new Date(),await businessTimezone(org)).slice(0,7)+"-01";
}

type Quota = {adjustments:number;pages:number;adjustmentsUsed:number;pagesUsed:number};
export async function maintenanceOverview(s:SessionContext,account:string) {
  const db=getSql(), org=s.organizationId, month=await maintenancePeriod(org);
  const canReadPortal = canUseModule(s,"inbox") && await portalEnabled(org);
  const [plans, requests, usage]=await Promise.all([
    db<Quota[]>`select p.adjustments,p.pages,
      (select count(*)::int from project_maintenance_use u where u.organization_id=p.organization_id and u.account_id=p.account_id and u.period=${month} and u.kind='adjustment') as "adjustmentsUsed",
      (select count(*)::int from project_maintenance_use u where u.organization_id=p.organization_id and u.account_id=p.account_id and u.period=${month} and u.kind='page') as "pagesUsed"
      from project_maintenance p where p.organization_id=${org} and p.account_id=${account}`,
    canReadPortal && canUseModule(s,"inbox",true) ? db<{id:string;name:string}[]>`select r.id,r.title name from customer_portal_request r
      join agency_contact c on c.organization_id=r.organization_id and c.contact_id=r.contact_id and c.account_id=${account}
      where r.organization_id=${org} and r.status<>'resolved'
        and not exists(select 1 from project_maintenance_use u where u.organization_id=r.organization_id and u.request_id=r.id)
      order by r.updated_at desc,r.id limit 100` : [],
    canReadPortal ? db<{id:string;name:string;kind:string;project:string}[]>`select r.id,r.title name,u.kind,p.title project from project_maintenance_use u
      join customer_portal_request r on r.organization_id=u.organization_id and r.id=u.request_id
      join agency_project p on p.organization_id=u.organization_id and p.id=u.project_id
      where u.organization_id=${org} and u.account_id=${account} and u.period=${month} order by r.title,r.id` : [],
  ]);
  return {plan:plans[0],requests,usage};
}
