import { getSql } from "@/lib/db";
import { businessTimezone } from "@/server/analytics/period";
export async function monthlySpend(org: string, agent?: string) {
  const tz = await businessTimezone(org),
    pg = getSql();
  const rows = await pg<
    { agent: string; spent: string }[]
  >`select agent,sum(cost) spent from agent_turn
 where organization_id=${org} and agent is not null ${agent ? pg`and agent=${agent}` : pg``}
 and created_at >= (date_trunc('month',now() at time zone ${tz}) at time zone ${tz}) group by agent`;
  return Object.fromEntries(rows.map((r) => [r.agent, Number(r.spent)]));
}
