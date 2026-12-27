import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { businessTimezone } from "@/server/analytics/period";
import { todayInTz } from "@/lib/time/slots";
import { accounts, published } from "./team-store";
import {
  defaults,
  financeSchema,
  forecast,
  reached,
  type Spend,
  type Settings,
} from "@/lib/agent-finance";

export async function owners(org: string) {
  return getSql()<
    { id: string; name: string }[]
  >`select m.id,u.name from member m join "user" u on u.id=m.user_id where m.organization_id=${org} and m.role='owner' order by u.name`;
}
export async function saveFinance(org: string, revision: number, s: Settings) {
  const ids = new Set((await owners(org)).map((m) => m.id));
  if (s.recipients.some((id) => !ids.has(id))) return false;
  const pg = getSql(),
    json = JSON.stringify(s);
  const rows =
    revision === 0
      ? await pg`insert into agent_finance (organization_id,settings) values(${org},${json}::text::jsonb) on conflict do nothing returning revision`
      : await pg`update agent_finance set revision=revision+1,settings=${json}::text::jsonb,next_check=now() where organization_id=${org} and revision=${revision} returning revision`;
  return rows.length === 1;
}
export async function report(org: string, notify = false) {
  const pg = getSql(),
    tz = await businessTimezone(org),
    date = todayInTz(new Date(), tz),
    period = date.slice(0, 7);
  const [[config], rows, team, channels] = await Promise.all([
    pg`select settings,revision from agent_finance where organization_id=${org}`,
    pg<
      Spend[]
    >`select agent,channel,coalesce(sum(cost),0)::float8 amount,coalesce(sum(estimate) filter(where cost is null),0)::float8 pending,count(cost)::int known,count(*)::int count
 from agent_usage_history where organization_id=${org} and created_at >= (${period + "-01"}::date::timestamp at time zone ${tz}) and created_at < ((${period + "-01"}::date+interval '1 month') at time zone ${tz}) group by agent,channel`,
    published(org),
    accounts(org),
  ]);
  const settings = config ? financeSchema.parse(config.settings) : defaults;
  function scope(key: string, label: string, limit: number, items: Spend[]) {
    const { amount, pending } = forecast(items, date);
    return { key, label, limit, used: amount + pending };
  }
  const limits = [
    scope("company", "Empresa", settings.company, rows),
    ...team.config.agents.map((a) =>
      scope(
        "agent:" + a.id,
        a.name,
        a.policy?.monthlyBudget ?? 0,
        rows.filter((r) => r.agent === a.id),
      ),
    ),
    ...Object.entries(settings.channels).map(([id, value]) =>
      scope(
        "channel:" + id,
        channels.find((c) => c.id === id)?.name ?? id,
        value,
        rows.filter((r) => r.channel === id),
      ),
    ),
  ].filter((l) => l.limit > 0);
  if(notify){
    const [info]=await pg`select (settings->>'budget')::numeric budget from ai_center where organization_id=${org}`
    const budget=Number(info?.budget)
    if(budget>0&&rows.reduce((a,r)=>a+r.amount+r.pending,0)>=budget*.8)
      await pg`insert into agent_finance_notice(organization_id,period,scope,label,threshold) values(${org},${period},'center','Central de IA',80) on conflict do nothing`
  }
  if (notify && settings.recipients.length) {
    for (const l of limits)
      for (const threshold of reached(l.used, l.limit, settings.thresholds)) {
        await pg`insert into agent_finance_notice(organization_id,period,scope,label,threshold)
 select organization_id,${period},${l.key},${l.label},${threshold} from agent_finance where organization_id=${org} and revision=${config!.revision} on conflict do nothing`;
      }
  }
  return {
    settings,
    revision: config?.revision ?? 0,
    limits,
    period,
    timezone: tz,
    updated: new Date().toISOString(),
    summary: forecast(rows, date),
  };
}
export async function financeNotices(s: SessionContext) {
  if (s.role !== "owner") return [];
  const pg = getSql();
  const rows =
    await pg`select n.id,n.label,n.threshold,n.created_at,n.scope from agent_finance_notice n
 join agent_finance f on f.organization_id=n.organization_id
 join member m on m.organization_id=n.organization_id and m.user_id=${s.userId} and m.role='owner'
 where n.organization_id=${s.organizationId} and ((n.scope='center' and exists(select 1 from ai_center c where c.organization_id=n.organization_id and (c.settings->>'budget')::numeric>0)) or (n.scope<>'center' and f.settings->'recipients' @> jsonb_build_array(m.id)
 and f.settings->'thresholds' @> jsonb_build_array(n.threshold))) and not(m.id=any(n.seen_by))
 and n.period=${todayInTz(new Date(), await businessTimezone(s.organizationId)).slice(0, 7)}
 order by n.created_at desc limit 20`;
  return rows.map((r) => ({
    id: r.id,
    version: 1,
    kind: "finance",
    action: "Orçamento de IA",
    contact: r.label,
    source: r.threshold + "% do limite mensal atingido",
    due: r.created_at,
    href: r.scope==="center"?"/settings/ai?aba=uso":"/agent#custos",
  }));
}
export async function dismissFinance(s: SessionContext, id: string) {
  if (s.role !== "owner") return;
  await getSql()`update agent_finance_notice n set seen_by=array_append(n.seen_by,m.id) from member m where n.organization_id=${s.organizationId} and n.id::text=${id} and m.organization_id=n.organization_id and m.user_id=${s.userId} and not(m.id=any(n.seen_by))`;
}
export async function processFinance() {
  const orgs =
    await getSql()`update agent_finance set next_check=now()+interval '1 minute' where organization_id in (select organization_id from agent_finance where next_check<=now() and (jsonb_array_length(settings->'recipients')>0 or exists(select 1 from ai_center c where c.organization_id=agent_finance.organization_id and (c.settings->>'budget')::numeric>0)) order by next_check limit 20 for update skip locked) returning organization_id`;
  for (const row of orgs)
    await report(row.organization_id, true).catch(() =>
      console.warn("Falha na atualização dos alertas de orçamento."),
    );
}
export function startFinance() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  setInterval(
    () =>
      void processFinance().catch(() =>
        console.warn("Falha ao consultar orçamentos."),
      ),
    15000,
  ).unref();
}
