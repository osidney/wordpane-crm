import { getSql } from "@/lib/db";
import { businessTimezone } from "@/server/analytics/period";

export type UsageInput = {
  org: string;
  id: string;
  agent: string;
  channel: string;
  kind: string;
  provider: string;
  model: string;
  estimate: number;
  limit?: number;
  channelLimit?: number;
};

export async function monthlySpend(org: string, agent?: string) {
  const tz = await businessTimezone(org),
    pg = getSql();
  const rows = await pg<
    { agent: string; spent: string }[]
  >`select agent,sum(coalesce(cost,estimate)) spent from agent_usage_history
 where organization_id=${org} and agent is not null ${agent ? pg`and agent=${agent}` : pg``}
 and created_at >= (date_trunc('month',now() at time zone ${tz}) at time zone ${tz}) group by agent`;
  return Object.fromEntries(rows.map((r) => [r.agent, Number(r.spent)]));
}

// A separate statement after the lock is required for a fresh READ COMMITTED snapshot.
export async function reserveUsage(u: UsageInput): Promise<boolean> {
  if (!u.org || !u.id || !Number.isFinite(u.estimate) || u.estimate < 0)
    return false;
  const pg = getSql(),
    tz = await businessTimezone(u.org);
  return pg.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended('agent_usage:' || ${u.org}::text,0))`;
    const [limits] =
      await tx`select (settings->>'reserve')::numeric fallback,(settings->>'company')::numeric company,(settings->'channels'->>${u.channel}::text)::numeric channel from agent_finance where organization_id=${u.org}`;
    const company = Number(limits?.company ?? 0),
      configured = Number(limits?.channel ?? 0),
      channel = u.channelLimit ? Math.min(configured || Infinity, u.channelLimit) : configured,
      agent = u.limit ?? 0;
    const local =
      u.provider === "local" &&
      ["index", "ocr"].includes(u.kind) &&
      u.estimate === 0;
    const estimate = u.estimate || (local ? 0 : Number(limits?.fallback ?? 0));
    if (!local && (company > 0 || channel > 0 || agent > 0)) {
      if (!estimate) return false;
      const [row] = await tx`select
 (${company}::numeric>0 and coalesce(sum(coalesce(cost,estimate)),0)+${estimate}::numeric>${company}::numeric)
 or (${channel}::numeric>0 and coalesce(sum(coalesce(cost,estimate)) filter(where channel=${u.channel}),0)+${estimate}::numeric>${channel}::numeric)
 or (${agent}::numeric>0 and coalesce(sum(coalesce(cost,estimate)) filter(where agent=${u.agent}),0)+${estimate}::numeric>${agent}::numeric) blocked
 from agent_usage_history where organization_id=${u.org} and created_at >= (date_trunc('month',statement_timestamp() at time zone ${tz}) at time zone ${tz})`;
      if (!row || row.blocked) return false;
    }
    const inserted =
      await tx`insert into agent_usage(organization_id,id,agent,channel,kind,provider,model,estimate,created_at)
 values (${u.org},${u.id},${u.agent},${u.channel},${u.kind},${u.provider},${u.model},${estimate},statement_timestamp())
 on conflict(organization_id,id) do nothing returning id`;
    return inserted.length === 1;
  });
}

// Keep unpriced attempts pending. Confirmed zero-cost failures release their reservation.
export async function finishUsage(
  u: UsageInput & {
    cost: number | null;
    input: number;
    output: number;
    failed: boolean;
  },
): Promise<void> {
  await getSql().begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended('agent_usage:' || ${u.org}::text,0))`;
    await tx`update agent_usage set state=${u.failed ? "failed" : "done"},cost=${u.cost},input_tokens=${u.input},output_tokens=${u.output},provider=${u.provider},model=${u.model}
 where organization_id=${u.org} and id=${u.id} and state='reserved'`;
  });
}
