import { getSql } from "@/lib/db";
import { businessTimezone, resolvePeriod } from "@/server/analytics/period";
import { getMarketingReport } from "@/server/marketing/analytics/queries";
import { published } from "@/server/ai/team-store";
import { economics, summarize, type Observation } from "@/lib/revenue-learning";

export async function revenueLearning(org: string) {
  const timezone = await businessTimezone(org);
  const { start, end, previousStart, dto } = resolvePeriod({ timezone });
  const pg = getSql();
  const [marketing, team, rows, usage] = await Promise.all([
    getMarketingReport(
      org,
      30,
      "BRL",
      false,
      dto.to,
      undefined,
      undefined,
      true,
    ),
    published(org),
    pg<Observation[]>`select l.created_at < ${start.toISOString()} as prior,p.channel,
 extract(hour from l.created_at at time zone 'UTC' at time zone ${timezone})::int as hour,
 s.kind='won' as won, payment.paid, t.agent,t.strategy
 from lead l join contact p on p.organization_id=l.organization_id and p.id=l.contact_id
 join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
 cross join lateral (
 select coalesce(sum(a.amount_cents),0)::float8/100 paid,min(coalesce(a.payment_confirmed_at,a.created_at at time zone 'UTC')) cutoff
 from asaas_charge a join conversation c on c.organization_id=a.organization_id and c.id=a.conversation_id and c.contact_id=l.contact_id
 where a.organization_id=l.organization_id and a.lead_id=l.id and a.environment='production' and a.create_state='ready'
 and a.payment_status in ('RECEIVED','RECEIVED_IN_CASH','DUNNING_RECEIVED') and not c.is_test and not c.crm_confidential
 ) payment
 left join lateral (
 select max(e.occurred_at) closed from lead_stage_event e where e.organization_id=l.organization_id and e.lead_id=l.id
 and not e.approximate and e.to_stage_kind in ('won','lost')
 ) outcome on true
 left join lateral (
 select x.agent,x.result->>'action' strategy from conversation c join agent_turn x on x.organization_id=c.organization_id and x.conversation_id=c.id
 where c.organization_id=l.organization_id and c.contact_id=l.contact_id and not c.is_test and not c.crm_confidential
 and x.state='sent' and x.agent is not null and x.sent_at>=l.created_at at time zone 'UTC'
 and x.sent_at<=least(payment.cutoff,case when s.kind in ('won','lost') then outcome.closed at time zone 'UTC' end,now())
 order by x.sent_at desc,x.id desc limit 1
 ) t on true
 where l.organization_id=${org} and l.created_at>=${previousStart.toISOString()} and l.created_at<${end.toISOString()} and l.removed_from_funnel_at is null
 and p.wa_identity !~ '@g[.]us$'
 and p.archived_at is null and not exists(select from conversation c where c.organization_id=l.organization_id and c.contact_id=l.contact_id and (c.is_test or c.crm_confidential))`,
    pg<
      { events: number; cost: number; pending: number }[]
    >`select count(*)::int events,coalesce(sum(cost),0)::float8 cost,count(*) filter(where cost is null)::int pending
 from agent_usage_history where organization_id=${org} and created_at>=${start.toISOString()} and created_at<${end.toISOString()}`,
  ]);
  const agents = team.config.agents.map(({ name, id }) => ({ name, id }));
  const summary = summarize(rows, agents);
  const { totals, alerts, campaigns } = marketing;
  const costs = usage[0]!;
  return {
    ...summary,
    timezone,
    agents,
    revision: team.revision,
    usage: costs,
    ...economics(summary.current, totals.spend, costs),
    marketing: {
      start: marketing.start,
      end: marketing.end,
      totals,
      alerts,
      campaigns: campaigns.map(
        ({ provider, name, leads, sales, spend, paid }) => ({
          provider,
          name,
          leads,
          sales,
          spend,
          paid,
        }),
      ),
    },
  };
}
