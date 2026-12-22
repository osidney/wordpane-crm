import { getSql } from "@/lib/db";
import { businessTimezone } from "@/server/analytics/period";
import { todayInTz } from "@/lib/time/slots";
import {
  metrics,
  formatGoal,
  progress,
  type Goal,
} from "@/lib/intelligence-goals";
import type { Finding } from "@/lib/management";

// Final movement per lead, following Results. A manual close credits the last
// recorded agent movement in the same window. No inferred pro-rata credit.
export async function readGoals(org: string, activeOnly = false) {
  const pg = getSql();
  const rows = await pg<
    Goal[]
  >`select id,metric,currency,starts::text,ends::text,allocations,guidance from intelligence_goal
 where organization_id=${org} and archived_at is null
 ${activeOnly ? pg`and starts<=current_date+1 and ends>=current_date-1` : pg``}
 order by ends desc,created_at desc`;
  if (!rows.length && activeOnly) return { goals: [], today: "" };
  const tz = await businessTimezone(org),
    today = todayInTz(new Date(), tz);
  const goals = rows.filter(
    (g) => !activeOnly || (g.starts <= today && today <= g.ends),
  );
  if (!goals.length) return { goals: [], today };
  const results = await pg`
 with closing as (
 select distinct on (g.id,e.lead_id) g.id goal,g.metric,g.currency money,g.starts,e.lead_id,e.contact_id,e.to_stage_kind,e.occurred_at,e.created_at,e.id
 from intelligence_goal g join lead_stage_event e on e.organization_id=g.organization_id
 where g.organization_id=${org} and g.id=any(${goals.map((g) => g.id)}::uuid[]) and g.archived_at is null
 and e.occurred_at >= (g.starts::timestamp at time zone ${tz}) at time zone 'UTC'
 and e.occurred_at < ((g.ends+1)::timestamp at time zone ${tz}) at time zone 'UTC'
 and e.occurred_at<=now() and not exists(select from conversation c where c.organization_id=g.organization_id and c.contact_id=e.contact_id and (c.is_test or c.crm_confidential))
 order by g.id,e.lead_id,e.occurred_at desc,e.created_at desc,e.id desc
 ), wins as (
 select c.*,l.amount_cents,l.currency,
 (select e.agent_snapshot->>'id' from lead_stage_event e where e.organization_id=${org} and e.lead_id=c.lead_id and e.agent_snapshot is not null
 and e.occurred_at >= (c.starts::timestamp at time zone ${tz}) at time zone 'UTC'
 and (e.occurred_at,e.created_at,e.id)<=(c.occurred_at,c.created_at,c.id)
 order by e.occurred_at desc,e.created_at desc,e.id desc limit 1) agent
 from closing c join lead l on l.organization_id=${org} and l.id=c.lead_id and l.contact_id=c.contact_id
 where c.to_stage_kind='won'
 and (c.metric<>'clients' or not exists(select from lead_stage_event h where h.organization_id=${org} and h.contact_id=c.contact_id and h.to_stage_kind='won' and (h.occurred_at,h.created_at,h.id)<(c.occurred_at,c.created_at,c.id)))
 and (c.metric<>'recovered' or exists(select from lead_stage_event h where h.organization_id=${org} and h.lead_id=c.lead_id and h.to_stage_kind='lost' and (h.occurred_at,h.created_at,h.id)<(c.occurred_at,c.created_at,c.id)))
 )
 select goal,agent,sum(case when metric<>'revenue' then 1 when coalesce(currency,money)=money then coalesce(amount_cents,0) else 0 end) total
 from wins where agent is not null group by goal,agent`;
  return {
    today,
    goals: goals.map((g) =>
      progress(
        g,
        today,
        new Map(
          results
            .filter((r) => r.goal === g.id)
            .map((r) => [r.agent, Number(r.total)]),
        ),
      ),
    ),
  };
}
export async function goalFindings(org: string): Promise<Finding[]> {
  const { goals } = await readGoals(org, true);
  return goals.flatMap((g) =>
    g.shares
      .filter((s) => s.behind)
      .map((s): Finding => ({
        manager: "goals",
        code: "quota",
        source: g.id,
        target: s.agent,
        action: "task",
        severity: 2,
        href: "/inteligencia?area=metas",
        title: "Revisar meta de " + s.name + " · " + metrics[g.metric],
        detail: `Abaixo do ritmo esperado. Realizado ${formatGoal(g.metric, g.currency, s.actual)} de ${formatGoal(g.metric, g.currency, s.quota)} até ${g.ends.split("-").reverse().join("/")}. Revise o funil e combine uma ação interna.`,
      })),
  );
}
