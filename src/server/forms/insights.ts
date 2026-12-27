import { getSql } from "@/lib/db";
import { sourceLabel } from "@/lib/form-traffic";

export type FormCounts = {
  source: string | null;
  version: number | null;
  currency: string | null;
  views: number;
  answers: number;
  external: number;
  linked: number;
  won: number;
  cents: string | null;
};

function bucket(label: string) {
  return { label, views: 0, answers: 0, external: 0, linked: 0, won: 0, money: new Map<string, bigint>() };
}
function add(row: ReturnType<typeof bucket>, data: FormCounts, sales: boolean) {
  row.views += Number(data.views);
  row.answers += Number(data.answers);
  row.external += Number(data.external);
  if (!sales) return;
  row.linked += Number(data.linked);
  row.won += Number(data.won);
  if (data.cents != null) {
    const currency = data.currency || "Sem moeda";
    row.money.set(currency, (row.money.get(currency) ?? BigInt(0)) + BigInt(data.cents));
  }
}
function serialize({money, ...row}: ReturnType<typeof bucket>) {
  const amounts = [...money].sort(([a], [b]) => a.localeCompare(b)).map(([currency, cents]) => {
    const sign = cents < 0 ? "-" : "";
    const value = cents < 0 ? -cents : cents;
    return currency + " " + sign + (value / BigInt(100)).toLocaleString("pt-BR") +
      "," + String(value % BigInt(100)).padStart(2, "0");
  });
  return { ...row, amounts, conversion: row.views ? (row.answers - row.external) / row.views : null };
}
export function summarizeForms(data: FormCounts[], byForm: boolean, sales: boolean) {
  const all = bucket("Total");
  const sources = new Map<string, ReturnType<typeof bucket>>();
  const versions = new Map<number, ReturnType<typeof bucket>>();
  const channels = new Map<string, typeof versions>();
  for (const item of data) {
    add(all, item, sales);
    const label = sourceLabel(item.source);
    if (Number(item.views) || item.answers) {
      const group = sources.get(label) ?? bucket(label);
      add(group, item, sales);
      sources.set(label, group);
    }
    if (byForm) {
      const key = item.version ?? 0;
      const group = versions.get(key) ?? bucket(key ? "V" + key : "Sem versão registrada");
      add(group, item, sales);
      versions.set(key, group);
      if (key && (Number(item.views) || item.answers)) {
        const channel = channels.get(label) ?? new Map<number, ReturnType<typeof bucket>>();
        const cell = channel.get(key) ?? bucket(group.label);
        add(cell, item, sales);
        channel.set(key, cell);
        channels.set(label, channel);
      }
    }
  }
  const order = [...versions.keys()].sort((a,b) => b-a);
  return {
    totals: serialize(all),
    sources: [...sources.values()].map(serialize).sort((a,b) => b.answers-a.answers || b.views-a.views),
    versions: order.map(v => serialize(versions.get(v)!)),
    // Uma versão sem visitas daquele canal continua disponível para comparação.
    // Eventos anteriores à coleta aparecem apenas em Todas as origens.
    versionsBySource: [...channels].sort(([a],[b]) => a.localeCompare(b,"pt-BR")).map(([source, channel]) => ({
      source,
      versions: order.filter(v => v > 0).map(v => serialize(channel.get(v) ?? bucket("V" + v))),
    })),
  };
}
export type FormInsights = ReturnType<typeof summarizeForms>;
export type InsightRow = FormInsights["totals"];

// A primeira resposta vinculada em toda a organização recebe o crédito. O recorte
// do formulário vem depois da deduplicação, inclusive ao filtrar um único formulário.
export async function formInsights(org: string, id: string | null, sales: boolean) {
  const sql = getSql();
  const data = await sql<FormCounts[]>`
    with hooks as (
      select id, views, draft is null as external from form_hook
      where organization_id = ${org} ${id ? sql`and id = ${id}` : sql``}
    ), first_touch as (
      select distinct on (lead_id) id, lead_id from form_answer
      where organization_id = ${org} and lead_id is not null
      order by lead_id, created_at, id
    ), sales as (
      select f.id, l.currency, s.kind = 'won' as won, l.amount_cents
      from first_touch f
      join lead l on l.id = f.lead_id and l.organization_id = ${org}
      join pipeline_stage s on s.id = l.stage_id and s.organization_id = ${org}
      where ${sales}::boolean
    ), traffic as (
      select v.hook_id, v.source, v.version, v.views from form_view_counts v
      join hooks h on h.id = v.hook_id where v.organization_id = ${org}
    ), legacy as (
      select h.views - coalesce(sum(t.views),0) as views from hooks h
      left join traffic t on t.hook_id = h.id group by h.id, h.views
    )
    select a.traffic_source as source, a.form_version as version, s.currency,
      0 as views, count(*)::int as answers, count(*) filter(where h.external)::int as external,
      count(s.id)::int as linked, count(*) filter(where s.won)::int as won,
      (sum(s.amount_cents) filter(where s.won))::text as cents
    from form_answer a
    join hooks h on h.id = a.hook_id
    left join sales s on s.id = a.id
    where a.organization_id = ${org}
    group by a.traffic_source, a.form_version, s.currency
    union all
    select source, version, null, sum(views)::bigint, 0, 0, 0, 0, null
      from traffic group by source, version
    union all
    select null, null, null, sum(views)::bigint, 0, 0, 0, 0, null from legacy having sum(views) > 0
    union all
    select null, version, null, 0, 0, 0, 0, 0, null from form_publication
      where organization_id = ${org} and hook_id = ${id}
  `;
  return summarizeForms(data, !!id, sales);
}
