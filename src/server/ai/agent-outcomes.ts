import { getSql } from "@/lib/db";
import type { Summary } from "@/lib/agent-returns";

// Select a single confirmed send before applying report filters.
export function outcomes(org: string, start: string, end: string) {
  const pg = getSql();
  return pg<Summary[]>`with outcomes as (
 select distinct on (h.lead_id) h.lead_id,h.contact_id,h.occurred_at at time zone 'UTC' as closed,h.to_stage_kind
 from lead_stage_event h where h.organization_id=${org} and not h.approximate and h.to_stage_kind in ('won','lost')
 order by h.lead_id,h.occurred_at desc,h.id desc
 ), wins as (
 select who.agent,who.channel, count(*) won,sum(l.amount_cents) filter(where l.currency='BRL') cents,count(*) filter(where l.currency is distinct from 'BRL' or l.amount_cents is null) unknown
 from outcomes o join lead l on l.organization_id=${org} and l.id=o.lead_id and l.contact_id=o.contact_id
 join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id and s.kind='won'
 join contact p on p.organization_id=l.organization_id and p.id=l.contact_id and p.wa_identity !~ '@g[.]us$'
 cross join lateral (
 select t.agent,t.channel from conversation c join agent_turn t on t.organization_id=c.organization_id and t.conversation_id=c.id
 where c.organization_id=${org} and c.contact_id=o.contact_id and not c.is_test and t.state='sent' and t.agent is not null and t.sent_at<=o.closed and t.sent_at>=o.closed-interval '30 days'
 order by t.sent_at desc,t.id desc limit 1
 ) who
 where o.to_stage_kind='won' and l.removed_from_funnel_at is null and o.closed>=${start}::timestamptz and o.closed<${end}::timestamptz group by who.agent,who.channel
 ), spend as (
 select agent,channel,count(*) events,sum(cost) cost,count(*) filter(where cost is null) pending from agent_usage_history where organization_id=${org} and created_at>=${start}::timestamptz and created_at<${end}::timestamptz group by agent,channel
 )
 select agent,channel,coalesce(events,0)::int events,coalesce(cost,0)::float8 cost,coalesce(pending,0)::int pending,coalesce(won,0)::int won,coalesce(cents,0)::float8 cents,coalesce(unknown,0)::int unknown from spend full join wins using(agent,channel) order by won desc,cost desc,agent,channel`;
}

export function mergeOutcomes(
  metrics: Record<string, unknown>[],
  totals: Summary[],
  agents: { id: string; name: string }[],
) {
  const rows = new Map(
    metrics.map((m) => [m.agent, { ...m, label: m.label || agents.find(a => a.id === m.agent)?.name || (m.agent ? "Agente anterior · " + String(m.agent).slice(0, 8) : "Sistema"), cost: 0, won: 0, unpriced: 0 }]),
  );
  for (const t of totals) {
    const row = rows.get(t.agent) ?? {
      agent: t.agent,
      label:
        agents.find((a) => a.id === t.agent)?.name ||
        (t.agent && t.agent !== "system" ? "Agente anterior · " + t.agent.slice(0, 8) : "Sistema"),
      cost: 0,
      won: 0,
      unpriced: 0,
      turns: 0,
      threads: 0,
      sent: 0,
      human: 0,
      pending: 0,
      qualified: 0,
      failed: 0,
      responses: 0,
      inputs: 0,
      outputs: 0,
      closed: 0,
      booked: 0,
    };
    row.cost += t.cost;
    row.won += t.won;
    row.unpriced += t.pending;
    rows.set(t.agent, row);
  }
  return Array.from(rows.values(), (r) => ({ ...r, cost: String(r.cost) }));
}
