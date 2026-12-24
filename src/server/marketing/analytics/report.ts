import { sourceProvider } from "@/lib/marketing";
import type {
  Provider,
  Metrics,
  Campaign,
  Ad,
  MarketingReport,
  PaidDimension,
} from "@/lib/marketing";

export type MediaRow = {
  provider: Provider;
  account_id: string;
  day: string;
  campaign_id: string;
  campaign_name: string;
  ad_group_id?: string | null;
  ad_group_name?: string | null;
  audience_name?: string | null;
  ad_id: string;
  ad_name: string;
  status: string;
  creative_url: string | null;
  preview_url: string | null;
  spend: number;
  impressions: number;
  clicks: number;
};
export type Deal = {
  hour?: number;
  id: string;
  name: string;
  contact_id: string;
  day: string;
  ad_origin: Record<string, string> | null;
  source_id: string | null;
  conversation_id: string | null;
  conversations: number;
  won: boolean;
  qualified: boolean;
  amount: number | null;
  paid: number;
  proposals: number;
};
export function empty(): Metrics {
  return {
    spend: 0,
    leads: 0,
    qualified: 0,
    sales: 0,
    revenue: 0,
    paid: 0,
    clicks: 0,
    impressions: 0,
    conversations: 0,
    proposals: 0,
  };
}
function add(to: Metrics, data: Partial<Metrics>) {
  for (const k of Object.keys(data) as (keyof Metrics)[])
    to[k] += Number(data[k] ?? 0);
}
export function offset(day: string, n: number) {
  const d = new Date(day + "T00:00:00Z");
  if (!Number.isFinite(d.valueOf()) || d.toISOString().slice(0, 10) !== day)
    throw new Error("Data de referência inválida.");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
type Attribution = { campaign: Campaign; ad?: Ad };
function addKey(
  map: Map<string, Attribution | null>,
  k: string,
  link: Attribution,
) {
  const last = map.get(k);
  if (last === undefined) map.set(k, link);
  else if (last?.campaign !== link.campaign || last.ad !== link.ad)
    map.set(k, null);
}
export function identify(
  map: Map<string, Attribution | null>,
  origin: Deal["ad_origin"],
  ref: string | null,
) {
  if (origin?.utm_medium?.toLowerCase() === "organic" && !ref) return null;
  // Never join on campaign names, contact names or a bare click identifier.
  const from = String(origin?.utm_source ?? "")
    .toLowerCase()
    .trim();
  const google = !!(
    origin?.gclid ||
    origin?.gbraid ||
    origin?.wbraid ||
    ["google", "googleads", "google_ads"].includes(from)
  );
  const meta = !!(
    origin?.fbclid ||
    origin?.fbc ||
    ["facebook", "instagram", "fb", "ig", "meta", "meta_ads"].includes(from)
  );
  const via = ref ? map.get("meta:ad:" + ref) : null;
  const sources = new Set(
    [
      sourceProvider(from),
      origin?.ttclid ? "tiktok" : null,
      origin?.twclid ? "x" : null,
      origin?.msclkid ? "microsoft" : null,
      origin?.li_fat_id ? "linkedin" : null,
      origin?.epik ? "pinterest" : null,
      google ? "google" : null,
      meta ? "meta" : null,
    ].filter(Boolean),
  );
  if (sources.size > 1) return null;
  const platform = [...sources][0];
  if (!platform) return via;
  const cid = origin?.utm_campaign,
    aid = origin?.utm_content;
  const campaign = cid && map.get(platform + ":campaign:" + cid);
  const ad = aid && map.get(platform + ":ad:" + aid);
  if (ref && (!via || platform !== "meta")) return null;
  if (ad && campaign && ad.campaign !== campaign.campaign) return null;
  if (
    via &&
    ((ad && ad.ad !== via.ad) ||
      (campaign && campaign.campaign !== via.campaign))
  )
    return null;
  return via || ad || campaign || null;
}
function safe(url: string | null) {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password
      ? u.href
      : null;
  } catch {
    return null;
  }
}

export function mediaIndex() {
  const campaigns = new Map<string, Campaign>(),
    ads = new Map<string, Ad>(),
    links = new Map<string, Attribution | null>();
  function include(r: MediaRow) {
    const key = JSON.stringify([r.provider, r.account_id, r.campaign_id]);
    let c = campaigns.get(key);
    if (!c) {
      c = {
        ...empty(),
        id: r.campaign_id,
        name: r.campaign_name,
        provider: r.provider,
        accountId: r.account_id,
        status: r.status,
        ads: [],
      };
      campaigns.set(key, c);
      addKey(links, r.provider + ":campaign:" + c.id, { campaign: c });
    }
    let a: Ad | undefined;
    if (r.ad_id) {
      const adKey = key + r.ad_id;
      a = ads.get(adKey);
      if (!a) {
        a = {
          ...empty(),
          id: r.ad_id,
          name: r.ad_name,
          ...(r.ad_group_id && {
            groupId: r.ad_group_id,
            groupName: r.ad_group_name || r.ad_group_id,
          }),
          ...(r.audience_name && { audience: r.audience_name }),
          status: r.status,
          creativeUrl: safe(r.creative_url),
          previewUrl: safe(r.preview_url),
        };
        ads.set(adKey, a);
        addKey(links, r.provider + ":ad:" + a.id, { campaign: c, ad: a });
      }
    }
    return { c, a };
  }
  return { include, links };
}

export function buildReport(
  rows: MediaRow[],
  deals: Deal[],
  start: string,
  end: string,
  currency: string,
  provider?: Provider,
  accountId?: string,
  detailLimit = 250,
) {
  const totals = empty(),
    previous = empty();
  const series = new Map<string, Metrics & { date: string }>();
  for (let d = start; d <= end; d = offset(d, 1))
    series.set(d, { ...empty(), date: d });
  const result: MarketingReport = {
    start,
    end,
    currency,
    totals,
    previous,
    campaigns: [],
    leads: [],
    daily: Array.from(series.values()),
    alerts: [],
    recommendations: [],
    heat: Array(42).fill(0),
    unattributed: 0,
    unattributedSales: 0,
  };
  const dimensions = new Map<string, PaidDimension>();
  function classify(
    c: Campaign,
    metrics: Partial<Metrics>,
    group?: string | null,
    title?: string | null,
    audience?: string | null,
  ) {
    for (const kind of ["group", "audience"] as const) {
      const id = kind === "group" ? group : audience;
      if (typeof id !== "string" || !id.trim() || id.length > 150) continue;
      const key = JSON.stringify([c.provider, c.accountId, c.id, kind, id]);
      const item = dimensions.get(key) ?? {
        ...empty(),
        kind,
        name: (kind === "group" && title) || id,
        campaign: c.name,
        provider: c.provider,
        accountId: c.accountId,
        tracked: false,
      };
      if (metrics.spend !== undefined) item.tracked = true;
      add(item, metrics);
      dimensions.set(key, item);
    }
  }
  const coverage = new Map<string, Set<string>>();
  const { include, links } = mediaIndex();
  const visible = new Set<Campaign>();
  const selected = (c: Campaign) =>
    (!provider || c.provider === provider) &&
    (!accountId || c.accountId === accountId);
  // Rows newest first. A campaign can have unattributed creative traffic.
  for (const r of rows) {
    const { c, a } = include(r);
    if (!selected(c)) continue;
    const account = r.provider + ":" + r.account_id;
    if (!coverage.has(account)) coverage.set(account, new Set());
    coverage.get(account)!.add(r.day);
    const m = { clicks: r.clicks, spend: r.spend, impressions: r.impressions };
    const day = series.get(r.day);
    if (!day) {
      add(previous, m);
      continue;
    }
    visible.add(c);
    add(totals, m);
    add(day, m);
    add(c, m);
    classify(c, m, r.ad_group_id, r.ad_group_name, r.audience_name);
    if (a) {
      if (!c.ads.includes(a)) c.ads.push(a);
      add(a, m);
    }
  }
  let missing = 0;
  for (const d of deals) {
    const day = series.get(d.day),
      match = identify(links, d.ad_origin, d.source_id);
    if (!match) {
      if (day) {
        result.unattributed++;
        if (d.won) result.unattributedSales++;
      }
      continue;
    }
    const { campaign: c, ad } = match;
    if (!selected(c)) continue;
    const m = {
      leads: 1,
      qualified: +(d.qualified || d.won),
      sales: +d.won,
      revenue: d.won ? (d.amount ?? 0) : 0,
      paid: d.paid,
      proposals: d.proposals,
      conversations: d.conversations,
    };
    if (!day) {
      add(previous, m);
      continue;
    }
    if (d.hour !== undefined && d.hour >= 0 && d.hour < 24) {
      const dow = (new Date(d.day + "T00:00:00Z").getUTCDay() + 6) % 7;
      const cell = Math.floor(d.hour / 4) * 7 + dow;
      result.heat![cell] = (result.heat![cell] ?? 0) + 1;
    }
    if (d.won && d.amount === null) missing++;
    visible.add(c);
    add(totals, m);
    add(day, m);
    add(c, m);
    classify(
      c,
      m,
      ad?.groupId || d.ad_origin?.ad_group_id,
      ad?.groupName,
      ad?.audience || d.ad_origin?.audience_name,
    );
    if (ad) {
      if (!c.ads.includes(ad)) c.ads.push(ad);
      add(ad, m);
    }
    if (result.leads.length < detailLimit)
      result.leads.push({
        id: d.id,
        contactId: d.contact_id,
        name: d.name,
        conversationId: d.conversation_id,
        campaignId: c.id,
        accountId: c.accountId,
        campaign: c.name,
        provider: c.provider,
        ad: ad?.name ?? "",
        ...(ad && { adId: ad.id }),
        amount: d.amount,
        qualified: m.qualified === 1,
        sale: d.won,
        quality: d.won
          ? "Venda"
          : d.qualified
            ? "Qualificado"
            : "Sem avaliação",
        reason: "",
        objection: "",
        nextAction: "",
      });
  }
  result.comparable =
    coverage.size > 0 &&
    [...coverage.values()].every((v) => v.size === series.size * 2);
  if (coverage.size && !result.comparable)
    result.alerts.push(
      "Comparação indisponível. Nem todos os dias têm dados nos dois períodos.",
    );
  if (dimensions.size) result.dimensions = Array.from(dimensions.values());
  result.campaigns = [...visible].sort((a, b) => b.spend - a.spend);
  if (!visible.size)
    result.alerts.push(
      "Sem dados de anúncios sincronizados no período e na moeda selecionada.",
    );
  if (result.unattributedSales)
    result.alerts.push(
      `${result.unattributedSales} ${result.unattributedSales === 1 ? "venda da empresa ficou fora do retorno" : "vendas da empresa ficaram fora do retorno"} por falta de vínculo comprovado nesta moeda.`,
    );
  if (missing)
    result.alerts.push(
      `${missing} ${missing === 1 ? "venda" : "vendas"} sem valor na moeda selecionada. Receita parcial.`,
    );
  if (totals.leads > result.leads.length)
    result.alerts.push(
      "Lista limitada aos 250 leads mais recentes. Os totais incluem a coorte inteira.",
    );
  if (
    totals.leads &&
    result.comparable &&
    previous.leads &&
    previous.spend &&
    totals.spend / totals.leads > (1.3 * previous.spend) / previous.leads
  )
    result.alerts.push(
      "Custo por lead subiu mais de 30% em relação ao período anterior.",
    );
  for (const c of result.campaigns
    .filter((c) => c.spend > 0 && !c.leads)
    .slice(0, 4))
    result.alerts.push(
      c.name +
        " tem investimento sem leads atribuídos. Confira o rastreamento antes de alterar a verba.",
    );
  const best = result.campaigns
    .filter((c) => c.spend > 0 && c.revenue > 0)
    .sort((a, b) => b.revenue / b.spend - a.revenue / a.spend)[0];
  if (best)
    result.recommendations.push(
      `${best.name} tem o maior retorno atribuído (${(best.revenue / best.spend).toFixed(2).replace(".", ",")}x). Verifique margem e volume antes de ampliar o investimento.`,
    );
  const worst = result.campaigns
    .filter((c) => c.leads >= 5 && c.qualified < c.leads)
    .sort((a, b) => a.qualified / a.leads - b.qualified / b.leads)[0];
  if (worst)
    result.recommendations.push(
      `Revise a oferta de ${worst.name}. ${worst.qualified} de ${worst.leads} leads passaram pela qualificação ou foram ganhos.`,
    );
  if (result.unattributed)
    result.recommendations.push(
      "Confira utm_source, utm_campaign com ID da campanha e utm_content com ID do anúncio nos links patrocinados.",
    );
  if (!result.recommendations.length)
    result.recommendations.push(
      "Confira a conexão e aguarde dados suficientes para comparar campanhas.",
    );
  return result;
}
