import { getSql } from "@/lib/db";
import { createHash } from "node:crypto";
import { type TransactionSql } from "postgres";
import {
  type Finding,
  type Policy,
  type Item,
  type Dashboard,
  managers,
  policy,
} from "@/lib/management";
import { published } from "@/server/ai/team-store";
import { businessTimezone } from "@/server/analytics/period";

export class RuleError extends Error {}
export type Context = { org: string; member: string };
export function fingerprint(f: Finding) {
  return createHash("sha256")
    .update(
      JSON.stringify([f.manager, f.code, f.source, f.action, f.target ?? ""]),
    )
    .digest("hex");
}
export const defaults = (manager: string): Policy => ({
  manager,
  enabled: false,
  level: 0,
  allowed: [],
  goal: "",
  limit: 5,
  minutes: manager === "support" ? 15 : 1440,
  budget: 0,
  agent: "",
  revision: 0,
});
export function rank(f: Finding, p: Policy, votes: number) {
  const match = p.goal
    .toLocaleLowerCase("pt-BR")
    .split(/[^\p{L}\d]+/u)
    .some(
      (w) =>
        w.length > 4 && (f.title + " " + f.detail).toLowerCase().includes(w),
    );
  return (
    f.severity * 10 +
    (p.level === 4 ? Math.max(-4, Math.min(4, votes)) + (match ? 3 : 0) : 0)
  );
}
export function plan(
  items: Finding[],
  policies: Policy[],
  votes: Record<string, number>,
) {
  const map = new Map(policies.map((p) => [p.manager, p]));
  const weight = (f: Finding) =>
    rank(
      f,
      map.get(f.manager) ?? defaults(f.manager),
      votes[f.manager + ":" + f.code] ?? 0,
    );
  return [...items].sort(
    (a, b) => weight(b) - weight(a) || a.manager.localeCompare(b.manager),
  );
}
export async function guard(tx: TransactionSql, { org, member }: Context) {
  const [who] =
    await tx`select id from member where id=${member} and organization_id=${org} and role='owner' and not team_invitation_pending for share`;
  if (!who)
    throw new RuleError("Apenas o proprietário pode gerenciar a operação.");
  await tx`insert into management_space(organization_id) values(${org}) on conflict do nothing`;
  const [state] =
    await tx`select * from management_space where organization_id=${org} for update`;
  if (!state) throw new RuleError("Configuração indisponível.");
  return state;
}
export async function log(
  tx: TransactionSql,
  c: Context,
  manager: string,
  label: string,
  id?: string,
  executed = false,
) {
  await tx`insert into management_log(organization_id,manager,actor,label,item_id,executed)values(${c.org},${manager},${c.member},${label.slice(0, 500)},${id ?? null},${executed})`;
}
export async function configs(
  org: string,
  tx: TransactionSql | ReturnType<typeof getSql> = getSql(),
) {
  const data =
    await tx`select settings from management_policy where organization_id=${org}`;
  const byKey = new Map(
    data.map((d) => [d.settings.manager, policy.parse(d.settings)]),
  );
  return Object.keys(managers).map((id) => byKey.get(id) ?? defaults(id));
}
export async function dashboard({ org }: Context): Promise<Dashboard> {
  const db = getSql(),
    tz = await businessTimezone(org);
  const [[space], policies, rows, history, counts, costs, team] =
    await Promise.all([
      db`select * from management_space where organization_id=${org}`,
      configs(org),
      db`select * from management_item where organization_id=${org} order by (status='open') desc,(finding->>'severity')::int desc,changed_at desc limit 600`,
      db`select label,manager,created_at,actor from management_log where organization_id=${org} order by id desc limit 100`,
      db`select manager,count(*)::int n from management_log where organization_id=${org} and executed and created_at>=date_trunc('day',now() at time zone ${tz}) at time zone ${tz} group by manager`,
      db`select substring(channel from 12) manager,ceil(sum(coalesce(cost,estimate))*100)::int n from agent_usage where organization_id=${org} and channel like 'management:%' and created_at>=date_trunc('month',now() at time zone ${tz}) at time zone ${tz} group by channel`,
      published(org),
    ]);
  const items: Item[] = rows.map((r) => ({
    ...r.finding,
    id: r.id,
    status: r.status,
    feedback: r.feedback,
    note: r.note,
    date: new Date(r.changed_at).toISOString(),
    taskId:
      r.status === "done" && ["task", "followup"].includes(r.effect?.action)
        ? r.effect.id
        : undefined,
    canUndo: r.status === "done" && r.effect?.reversible === "yes",
  }));
  const scores: Record<string, number> = {},
    usage: Dashboard["usage"] = {};
  for (const { manager } of policies) {
    if (space?.last_scan)
      scores[manager] = Math.max(
        0,
        100 -
          items
            .filter((i) => i.manager === manager && i.status === "open")
            .reduce((n, i) => n + 5 * 2 ** (i.severity - 1), 0),
      );
    usage[manager] = {
      count: counts.find((r) => r.manager === manager)?.n ?? 0,
      cost: costs.find((r) => r.manager === manager)?.n ?? 0,
    };
  }
  return {
    policies,
    paused: space?.paused ?? true,
    items,
    agents: team.config.agents
      .filter((a) => a.enabled)
      .map((a) => ({ id: a.id, name: a.name })),
    history: history.map((r) => ({
      manager: r.manager,
      label: r.label,
      date: new Date(r.created_at).toISOString(),
    })),
    lastScan: space?.last_scan ? new Date(space.last_scan).toISOString() : null,
    brief: space?.briefs?.director ?? "",
    briefs: space?.briefs ?? {},
    scores,
    usage,
  };
}
