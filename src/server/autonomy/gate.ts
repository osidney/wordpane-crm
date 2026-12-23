import type { TransactionSql } from "postgres";
import { getSql } from "@/lib/db";
import { initial, denial, policy, type Area } from "@/lib/autonomy";
type Request = {
  org: string;
  area: Area;
  agent: string;
  action: string;
  channel: string;
  reference: string;
  tx?: TransactionSql;
};
export async function lockControl(tx: TransactionSql, org: string) {
  await tx`select pg_advisory_xact_lock(hashtextextended('autonomy:' || ${org}::text,0))`;
}
async function decide(x: Request, write: boolean) {
  const { org, area, action, agent, channel, reference, tx } = x;
  const db = tx ?? getSql();
  if (write && tx) await lockControl(tx, org);
  const [row] =
    await db`select paused,revision,policies->${area}::text as rules,coalesce((select timezone from calendar_settings where organization_id=${org} limit 1),'America/Sao_Paulo') as zone from autonomy_control where organization_id=${org}`;
  if (!row || (!row.paused && (!row.rules || row.rules.mode === "inherit")))
    return { allowed: true, reason: "", ticket: null };
  const p = policy.parse(row.rules ?? initial) as ReturnType<
    typeof policy.parse
  >;
  const [usage] =
    await db`select extract(hour from clock_timestamp() at time zone ${row.zone}) as hour,count(*) as total from autonomy_activity where organization_id=${org} and area=${area} and status in ('reserved','done','review','failed') and created_at>=date_trunc('day',now() at time zone ${row.zone}) at time zone ${row.zone}`;
  const reason = denial(
    row.paused,
    p,
    x,
    Number(usage!.hour),
    Number(usage!.total),
  );
  if (!write && (!reason || !("record" in x && x.record)))
    return { allowed: !reason, reason, ticket: null };
  const status = reason
    ? row.paused
      ? "blocked"
      : (
          {
            observe: "observed",
            consult: "suggested",
            copilot: "pending",
          } as Record<string, string>
        )[p.mode] || "blocked"
    : "reserved";
  const [event] =
    await db`insert into autonomy_activity(organization_id,area,action,agent,channel,reference,status,reason,revision) values(${org},${area},${action},${agent},${channel},${reference},${status},${reason || "Autorizada pelas regras da área."},${row.revision}) on conflict do nothing returning id`;
  if (!event)
    return {
      allowed: false,
      reason: "Ação já registrada. Confira o histórico antes de repetir.",
      ticket: null,
    };
  return {
    status,
    allowed: !reason,
    reason,
    ticket: reason ? null : String(event.id),
  };
}
export const checkAutonomy = (x: Request & { record?: boolean }) =>
  decide(x, false);
export async function reserveAutonomy(x: Request) {
  if (x.tx) return decide(x, true);
  return getSql().begin((tx) => decide({ ...x, tx }, true));
}
export async function finishAutonomy(
  ticket: string | null,
  status: "done" | "failed" | "review",
  tx?: TransactionSql,
) {
  if (ticket)
    await (tx ??
      getSql())`update autonomy_activity set status=${status},finished_at=now() where id=${ticket} and status='reserved'`;
}

// Short-circuit before generating content. The final reservation still checks
// the latest policy after routing, including every action in the plan.
export async function stopped(org: string, area: Area) {
  const [row] =
    await getSql()`select paused or policies->${area}::text->>'mode'='off' as stopped from autonomy_control where organization_id=${org}`;
  return !!row?.stopped;
}
