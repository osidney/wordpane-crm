import { z } from "zod";
import {
  providers,
  sourceProvider,
  isProvider,
  type Provider,
} from "@/lib/marketing";
import { ZERNIO_BASE } from "@/server/zernio";
import { type Account, ConnectorError, type Daily } from "./providers";

export type ZernioAccount = Account & { provider: Provider; manager: string };
const invalid = () =>
  new ConnectorError(
    "A Zernio retornou dados incompletos ou inconsistentes. Sincronize novamente.",
  );
async function read<T extends z.ZodType>(
  token: string,
  path: string,
  query: Record<string, string>,
  schema: T,
): Promise<z.infer<T>> {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    throw new ConnectorError("Conexões externas bloqueadas no simulador.");
  if (!token) throw new ConnectorError("Selecione uma chave da Zernio.");
  const res = await fetch(
    ZERNIO_BASE + path + "?" + new URLSearchParams(query),
    {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    },
  );
  if (res.status === 202)
    throw new ConnectorError(
      "A Zernio ainda está importando o histórico. Tente sincronizar mais tarde.",
    );
  if (!res.ok)
    throw new ConnectorError(
      [401, 403].includes(res.status)
        ? "Revise a chave e as permissões de anúncios na Zernio."
        : res.status === 429
          ? "Limite de consultas da Zernio atingido. Tente mais tarde."
          : "Não foi possível consultar os anúncios na Zernio.",
    );
  const result = schema.safeParse(await res.json());
  if (!result.success) throw invalid();
  return result.data;
}
const connectionPage = z.object({
  accounts: z.array(
    z.object({
      _id: z.string(),
      platform: z.string(),
      isActive: z.boolean().optional(),
    }),
  ),
  pagination: z.object({ nextCursor: z.string().nullish() }).nullish(),
});
const advertisers = z.object({
  accounts: z.array(
    z.object({
      id: z.string(),
      name: z.string().nullish(),
      currency: z.string().nullish(),
      selected: z.boolean().optional(),
      timezoneName: z.string().nullish(),
      timezone: z.string().nullish(),
      timeZone: z.string().nullish(),
    }),
  ),
});
const idPattern = /^[a-zA-Z0-9_-]{1,110}$/;
const nativeId = (p: Provider, id: string) =>
  p === "meta"
    ? id.replace(/^act_/, "")
    : p === "google"
      ? id.replaceAll("-", "")
      : id;
function zone(value?: string | null) {
  if (value)
    try {
      return new Intl.DateTimeFormat("en", {
        timeZone: value,
      }).resolvedOptions().timeZone;
    } catch {}
  // Use UTC for the scheduling window only. Daily dates come directly from Zernio.
  return "UTC";
}
// Only ad-specific grants. Never treat access to a posting account as consent for Ads.
export async function discoverZernio(token: string): Promise<ZernioAccount[]> {
  const found = new Map<string, ZernioAccount>();
  const query: Record<string, string> = {
    limit: "100",
    status: "connected",
    platforms: providers.map((p) => p + "ads").join(","),
  };
  let missingCurrency = false;
  for (let i = 0; i < 100; i++) {
    const page = await read(token, "/accounts", query, connectionPage);
    for (const connection of page.accounts) {
      const manager = connection._id;
      const provider = providers.find((p) => p + "ads" === connection.platform);
      if (
        !provider ||
        connection.isActive === false ||
        !idPattern.test(manager)
      )
        continue;
      const list = await read(
        token,
        "/ads/accounts",
        { accountId: manager, inScopeOnly: "true" },
        advertisers,
      );
      for (const item of list.accounts) {
        const id = nativeId(provider, item.id);
        if (!idPattern.test(id) || item.selected === false) continue;
        const currency = item.currency?.toUpperCase();
        if (!currency || !/^[A-Z]{3}$/.test(currency)) {
          missingCurrency = true;
          continue;
        }
        const k = provider + ":" + id;
        if (!found.has(k))
          found.set(k, {
            provider,
            id,
            manager,
            name: item.name?.trim() || item.id,
            currency,
            timezone: zone(item.timezoneName || item.timezone || item.timeZone),
          });
      }
    }
    if (!page.pagination?.nextCursor) {
      if (!found.size && missingCurrency)
        throw new ConnectorError(
          "A Zernio não informou a moeda das contas. Confira os dados no gerenciador de anúncios.",
        );
      return [...found.values()];
    }
    query.cursor = page.pagination.nextCursor;
  }
  throw invalid();
}
const amount = z.number().finite().nonnegative();
const metric = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  spend: amount,
  clicks: amount.int().safe(),
  impressions: amount.int().safe(),
});
const ad = z.object({
  platformAdId: z.string().nullish(),
  platformAdAccountId: z.string().nullish(),
  name: z.string().nullish(),
  status: z.string().nullish(),
  daily: z.array(metric).nullish(),
  creative: z.record(z.string(), z.unknown()).nullish(),
});
const campaign = z.object({
  platformCampaignId: z.string().nullish(),
  platform: z.string(),
  platformAdAccountId: z.string(),
  campaignName: z.string().nullish(),
  currency: z.string().nullish(),
  status: z.string().nullish(),
  daily: z.array(metric),
  adSets: z.array(z.object({ platformAdSetId:z.string().nullish(),name:z.string().nullish(),audienceName:z.string().nullish(), ads: z.array(ad) })),
});
const tree = z.object({
  campaigns: z.array(campaign),
  pagination: z.object({
    page: amount.int(),
    pages: amount.int(),
    total: amount.int(),
  }),
  backfillPending: z.boolean().optional(),
});
function link(value: unknown) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password)
      return url.href;
  } catch {}
  return "";
}
// /ads/tree caps each ad set at 100 ads. Preserve residual campaign totals
// without inventing ad identifiers or double-counting campaign and ad rows.
function rows(
  c: z.infer<typeof campaign>,
  provider: Provider,
  a: Account,
  from: string,
  to: string,
) {
  if (
    sourceProvider(c.platform) !== provider ||
    nativeId(provider, c.platformAdAccountId) !== a.id ||
    (c.currency && c.currency.toUpperCase() !== a.currency)
  )
    throw invalid();
  const residual = new Map<string, Daily>();
  const output = new Map<string, Daily>();
  for (const d of c.daily) {
    if (d.date < from || d.date > to || residual.has(d.date)) throw invalid();
    residual.set(d.date, {
      day: d.date,
      campaign_id: c.platformCampaignId || "ungrouped",
      campaign_name: c.campaignName || "Sem campanha",
      status: c.status || "",
      spend: d.spend,
      clicks: d.clicks,
      impressions: d.impressions,
      ad_id: "",
      ad_name: "Sem detalhamento de anúncio",
      creative_url: "",
      preview_url: "",
    });
  }
  for (const set of c.adSets)
    for (const item of set.ads) {
      const id = item.platformAdId;
      if (!id) continue;
      if (
        item.platformAdAccountId &&
        nativeId(provider, item.platformAdAccountId) !== a.id
      )
        throw invalid();
      for (const d of item.daily ?? []) {
        if (!d.spend && !d.clicks && !d.impressions) continue;
        const total = residual.get(d.date);
        if (!total) throw invalid();
        total.spend -= d.spend;
        total.clicks -= d.clicks;
        total.impressions -= d.impressions;
        const key = d.date + ":" + id;
        const prev = output.get(key);
        const cr = item.creative;
        output.set(key, {
          ...total,
          ...(set.platformAdSetId && (!prev || prev.ad_group_id===set.platformAdSetId) && {ad_group_id:set.platformAdSetId,ad_group_name:set.name||set.platformAdSetId}),
          ...(set.audienceName && (!prev || prev.audience_name===set.audienceName) && {audience_name:set.audienceName}),
          ad_id: id,
          ad_name: item.name || "Anúncio " + id,
          status: item.status || total.status,
          spend: (prev?.spend ?? 0) + d.spend,
          clicks: (prev?.clicks ?? 0) + d.clicks,
          impressions: (prev?.impressions ?? 0) + d.impressions,
          creative_url: link(cr?.permalink || cr?.previewUrl),
          preview_url: link(
            cr?.thumbnailUrl ||
              cr?.imageUrl ||
              cr?.thumbnail_url ||
              cr?.image_url,
          ),
        });
      }
    }
  for (const r of residual.values()) {
    if (r.spend < -0.00001 || r.clicks < 0 || r.impressions < 0)
      throw invalid();
    r.spend = Math.max(0, r.spend);
    if (r.spend > 0.000001 || r.clicks || r.impressions) output.set(r.day, r);
  }
  return [...output.values()];
}
export async function reportZernio(
  provider: string,
  token: string,
  a: Account,
  since: string,
  today: string,
): Promise<Daily[]> {
  if (
    !isProvider(provider) ||
    !a.manager ||
    !idPattern.test(a.manager) ||
    !idPattern.test(a.id)
  )
    throw invalid();
  const data: Daily[] = [];
  const seen = new Set<string>();
  for (let page = 1; page <= 1000; page++) {
    const result = await read(
      token,
      "/ads/tree",
      {
        accountId: a.manager,
        adAccountId: provider === "meta" ? "act_" + a.id : a.id,
        platform: provider + "ads",
        timeIncrement: "1",
        dailyLevel: "ad",
        depth: "ad",
        fromDate: since,
        toDate: today,
        page: String(page),
        limit: "10",
      },
      tree,
    );
    if (result.backfillPending || result.pagination.page !== page)
      throw invalid();
    for (const c of result.campaigns) {
      const id = c.platformCampaignId || "ungrouped";
      if (seen.has(id)) throw invalid();
      seen.add(id);
      data.push(...rows(c, provider, a, since, today));
    }
    if (page >= result.pagination.pages) {
      if (result.pagination.total !== seen.size) throw invalid();
      return data;
    }
  }
  throw invalid();
}
