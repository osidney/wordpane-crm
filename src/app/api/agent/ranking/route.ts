import { apiError, withAuth } from "@/lib/api";
import { getSql } from "@/lib/db";
import type { Activity } from "@/lib/agent-ranking";
import { todayInTz } from "@/lib/time/slots";
import { businessTimezone, resolvePeriod } from "@/server/analytics/period";

export const GET = withAuth(async (s) => {
  if (s.role !== "owner")
    return apiError(
      403,
      "forbidden",
      "Somente o proprietário pode consultar as metas.",
    );
  const org = s.organizationId;
  const timezone = await businessTimezone(org);
  const to = todayInTz(new Date(), timezone);
  const from = to.slice(0, 7) + "-01";
  const { start, end } = resolvePeriod({ timezone, from, to });
  const pg = getSql();
  const rows = await pg<Activity[]>`
 with sends as (
  select t.agent, count(*)::int replies,
   count(*) filter(where t.sent_at >= m.created_at at time zone 'UTC')::int timed,
   coalesce(sum(extract(epoch from t.sent_at - (m.created_at at time zone 'UTC'))) filter(where t.sent_at >= m.created_at at time zone 'UTC'),0)::float8 elapsed
  from agent_turn t join conversation c on c.id=t.conversation_id and c.organization_id=t.organization_id
  left join message m on m.id=t.message_id and m.organization_id=t.organization_id and m.conversation_id=c.id and m.direction='in'
  where t.organization_id=${org} and t.state='sent' and not c.is_test and t.agent is not null
    and t.sent_at>=${start.toISOString()}::timestamptz and t.sent_at<${end.toISOString()}::timestamptz
  group by t.agent
 ), events as (
  select e.id,e.lead_id,e.to_stage_kind,e.occurred_at,e.agent_snapshot->>'id' agent
  from lead_stage_event e
  where e.organization_id=${org} and not e.approximate
    and e.occurred_at >= (${start.toISOString()}::timestamptz at time zone 'UTC')
    and e.occurred_at < (${end.toISOString()}::timestamptz at time zone 'UTC')
 ), last_result as (
  select distinct on (lead_id) lead_id,occurred_at,to_stage_kind
  from events where to_stage_kind in ('won','lost') order by lead_id,occurred_at desc,id desc
 ), moved as (
  select distinct on (e.lead_id) e.agent,e.lead_id,r.to_stage_kind='won' as won
  from events e left join last_result r on e.lead_id=r.lead_id
  where e.agent is not null and (r.lead_id is null or e.occurred_at<=r.occurred_at)
  order by e.lead_id,e.occurred_at desc,e.id desc
 ), leads as (
  select agent,count(*)::int leads,count(*) filter(where won)::int wins from moved group by agent
 )
 select agent, coalesce(replies,0) replies,coalesce(timed,0) timed,coalesce(elapsed,0) elapsed,
 coalesce(leads,0) leads,coalesce(wins,0) wins from sends full join leads using(agent)`;
  return Response.json(
    { rows, from, to, timezone },
    { headers: { "Cache-Control": "no-store" } },
  );
});
