import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import type { ResolvedPeriod } from "@/server/analytics/period";
import { verticalActive } from "@/server/verticals/access";
import { staffScope } from "./service";

export async function legalResults(actor:SessionContext,period:ResolvedPeriod) {
  if(!canUseModule(actor,"legal") || !await verticalActive(actor.organizationId,"legal")) return null;
  const pg=getSql(),org=actor.organizationId,start=period.start.toISOString(),end=period.end.toISOString();
  const allowMoney=canUseModule(actor,"finance");
  const scoped=pg`select c.* from legal_case c where organization_id=${org} and ${staffScope(pg,actor)}`;
  const [counts,groups,cash]=await Promise.all([
    pg<{cases:number;deadlines:number;pending:number;overdue:number;documents:number;minutes:number}[]>`with cases as (${scoped})
      select
      (select count(*)::int from cases where stage='active') as cases,
      (select count(*)::int from legal_event e join cases c on c.id=e.case_id
        where e.kind='deadline' and e.occurs_at>=${start}::text::timestamptz and e.occurs_at<${end}::text::timestamptz) as deadlines,
      (select count(*)::int from legal_event e join cases c on c.id=e.case_id where e.kind='deadline' and e.state='pending'
        and e.occurs_at>=${start}::text::timestamptz and e.occurs_at<${end}::text::timestamptz) as pending,
      (select count(*)::int from legal_event e join cases c on c.id=e.case_id where e.kind='deadline' and e.state in ('pending','confirmed')
        and e.occurs_at>=${start}::text::timestamptz and e.occurs_at<${end}::text::timestamptz
        and coalesce(e.internal_due_at,e.occurs_at)<now()) as overdue,
      (select count(*)::int from legal_document_request d join cases c on c.id=d.case_id where c.stage='active' and d.state in ('pending','correction')) as documents,
      (select coalesce(sum(t.minutes),0)::float from legal_case_entry t join cases c on c.id=t.case_id
        where t.kind='time' and t.recorded_at>=${start}::text::timestamptz and t.recorded_at<${end}::text::timestamptz) as minutes`,
    pg<{practice:string;owner:string;cases:number;deadlines:number}[]>`with cases as (${scoped})
      select c.practice,coalesce(u.name,'Sem responsável') as owner,count(*)::int cases,
      coalesce(sum(open.deadlines),0)::int as deadlines
      from cases c left join member m on m.organization_id=c.organization_id and m.id=c.responsible_id
      left join "user" u on u.id=m.user_id
      left join lateral (select count(*)::int as deadlines from legal_event e where e.case_id=c.id and e.kind='deadline'
        and e.state in ('pending','confirmed') and e.occurs_at>=${start}::text::timestamptz and e.occurs_at<${end}::text::timestamptz) open on true
      where c.stage='active' group by c.practice,m.id,u.name order by deadlines desc,cases desc,c.practice limit 100`,
    allowMoney?pg<{contracted:number;paid:number;overdue:number;expenses:number}[]>`with cases as (${scoped}),
      charges as (select a.* from asaas_charge a where a.organization_id=${org} and a.lead_id in (select lead_id from cases)
        and a.create_state='ready' and a.environment='production'
        and a.created_at>=${start}::text::timestamp and a.created_at<${end}::text::timestamp)
      select
        (select coalesce(sum(p.total_cents),0)::float from crm_proposal p where p.organization_id=${org}
          and p.id in (select proposal_id from cases) and p.status='accepted'
          and p.accepted_at>=${start}::text::timestamptz and p.accepted_at<${end}::text::timestamptz) as contracted,
        coalesce(sum(amount_cents) filter(where payment_status in ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH')),0)::float as paid,
        coalesce(sum(amount_cents) filter(where payment_status='OVERDUE'),0)::float as overdue,
        (select coalesce(sum(t.amount_cents),0)::float from legal_case_entry t join cases c on c.id=t.case_id where t.kind='expense'
          and t.recorded_at>=${start}::text::timestamptz and t.recorded_at<${end}::text::timestamptz) as expenses
        from charges`:[],
  ]);
  return {total:counts[0]!,groups,finance:cash[0]??null};
}
