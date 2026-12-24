import { z } from "zod";
export type Provider = "google" | "meta";
export type Credentials = { token: string; expires: number; refresh?: string };
export type Account = {
  id: string;
  name: string;
  currency: string;
  timezone: string;
  manager?: string;
};
export type Daily = {
  day: string;
  campaign_id: string;
  campaign_name: string;
  ad_group_id?:string; ad_group_name?:string; audience_name?:string;
  ad_id: string;
  ad_name: string;
  status: string;
  spend: number;
  impressions: number;
  clicks: number;
  creative_url: string;
  preview_url: string;
};
export class ConnectorError extends Error {}
export function connectorMessage(e: unknown) {
  return e instanceof ConnectorError
    ? e.message
    : "Não foi possível atualizar a conta. Confira as permissões e tente novamente.";
}
export function provider(p: string): Provider {
  if (p !== "google" && p !== "meta")
    throw new ConnectorError("Plataforma inválida.");
  return p;
}
export function checkConfig(p: Provider) {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    throw new ConnectorError("Conexões externas bloqueadas no simulador.");
  const {
    MARKETING_GOOGLE_CLIENT_ID: g,
    MARKETING_GOOGLE_CLIENT_SECRET: s,
    MARKETING_GOOGLE_DEVELOPER_TOKEN: d,
    MARKETING_META_APP_ID: m,
    MARKETING_META_APP_SECRET: t,
  } = process.env;
  if (p === "google" && g && s && d)
    return { client_id: g, client_secret: s, developer: d };
  if (p === "meta" && m && t)
    return { client_id: m, client_secret: t, developer: "" };
  throw new ConnectorError(
    "Configure as credenciais da plataforma na instalação.",
  );
}
const graph = "https://graph.facebook.com/v25.0/",
  ads = "https://googleads.googleapis.com/v24/",
  googleToken = "https://oauth2.googleapis.com/token";
export function authorize(p: Provider, state: string, redirect_uri: string) {
  const { client_id } = checkConfig(p);
  const params = new URLSearchParams({
    client_id,
    state,
    redirect_uri,
    response_type: "code",
  });
  if (p === "google") {
    params.set("scope", "https://www.googleapis.com/auth/adwords");
    params.set("access_type", "offline");
    params.set("prompt", "consent select_account");
    return "https://accounts.google.com/o/oauth2/v2/auth?" + params;
  }
  params.set("scope", "ads_read");
  return "https://www.facebook.com/v25.0/dialog/oauth?" + params;
}
async function request<T extends z.ZodType>(
  url: string,
  schema: T,
  headers: Record<string, string> = {},
  body?: string | URLSearchParams,
): Promise<z.infer<T>> {
  const res = await fetch(url, {
    method: body ? "POST" : "GET",
    cache: "no-store",
    redirect: "error",
    headers,
    body,
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok)
    throw new ConnectorError(
      [401, 403].includes(res.status)
        ? "Revise o acesso da conta e reconecte."
        : res.status === 429
          ? "Limite da plataforma atingido. Tente mais tarde."
          : "Falha na consulta à plataforma. Confira a autorização e a versão da API.",
    );
  return schema.parse(await res.json());
}
const bearer = (t: string) => ({ Authorization: "Bearer " + t });
const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().optional(),
  expires_in: z.number().optional(),
});
async function tokens(url: string, input: Record<string, string>) {
  const r = await request(url, tokenSchema, {}, new URLSearchParams(input));
  return {
    token: r.access_token,
    refresh: r.refresh_token,
    expires: Date.now() + (r.expires_in ?? 3600) * 1000,
  };
}
export async function exchange(
  p: Provider,
  code: string,
  redirect_uri: string,
): Promise<Credentials> {
  const { client_id, client_secret } = checkConfig(p);
  if (p === "meta") {
    const temp = await tokens(graph + "oauth/access_token", {
      client_id,
      client_secret,
      redirect_uri,
      code,
    });
    return tokens(graph + "oauth/access_token", {
      client_id,
      client_secret,
      grant_type: "fb_exchange_token",
      fb_exchange_token: temp.token,
    });
  }
  const result = await tokens(googleToken, {
    client_id,
    client_secret,
    redirect_uri,
    code,
    grant_type: "authorization_code",
  });
  if (!result.refresh)
    throw new ConnectorError("Autorize o acesso contínuo ao Google Ads.");
  return result;
}
export async function valid(p: Provider, c: Credentials): Promise<Credentials> {
  const { client_id, client_secret } = checkConfig(p);
  if (c.expires > Date.now() + 90000) return c;
  if (p !== "google" || !c.refresh)
    throw new ConnectorError("A autorização expirou. Reconecte a conta.");
  const fresh = await tokens(googleToken, {
    client_id,
    client_secret,
    refresh_token: c.refresh,
    grant_type: "refresh_token",
  });
  return { ...fresh, refresh: fresh.refresh || c.refresh };
}
const id = z.string().regex(/^\d+$/),
  day = z.string().date(),
  num = z.coerce.number().nonnegative().finite();
const full = () =>
  new ConnectorError(
    "A consulta ficou muito extensa. Reduza o volume ou tente novamente.",
  );
async function google<T extends z.ZodType>(
  token: string,
  account: string,
  query: string,
  schema: T,
  manager?: string,
) {
  const headers = {
    ...bearer(token),
    "developer-token": checkConfig("google").developer,
    "Content-Type": "application/json",
    ...(manager ? { "login-customer-id": id.parse(manager) } : {}),
  };
  const rows: z.infer<T>[] = [];
  let pageToken: string | undefined;
  for (let n = 0; n < 100; n++) {
    const result = await request(
      ads + "customers/" + id.parse(account) + "/googleAds:search",
      z.object({
        results: z.array(schema).optional(),
        nextPageToken: z.string().optional(),
      }),
      headers,
      JSON.stringify({ query, pageToken }),
    );
    for (const r of result.results ?? []) rows.push(r);
    pageToken = result.nextPageToken;
    if (!pageToken) return rows;
  }
  throw full();
}
async function meta<T extends z.ZodType>(
  token: string,
  path: string,
  params: Record<string, string>,
  schema: T,
) {
  const rows: z.infer<T>[] = [];
  const q = new URLSearchParams({ limit: "250", ...params });
  for (let n = 0; n < 500; n++) {
    const page = await request(
      graph + path + "?" + q,
      z.object({
        data: z.array(schema),
        paging: z
          .object({
            next: z.string().optional(),
            cursors: z.object({ after: z.string().optional() }).optional(),
          })
          .optional(),
      }),
      bearer(token),
    );
    for (const r of page.data) rows.push(r);
    if (!page.paging?.next) return rows;
    const cursor =
      page.paging.cursors?.after ??
      new URL(page.paging.next).searchParams.get("after");
    if (!cursor || cursor === q.get("after")) throw full();
    q.set("after", cursor);
  }
  throw full();
}
export async function discover(p: Provider, token: string): Promise<Account[]> {
  const { developer } = checkConfig(p);
  if (p === "meta")
    return (
      await meta(
        token,
        "me/adaccounts",
        { fields: "account_id,name,currency,timezone_name,account_status" },
        z.object({
          account_id: id,
          name: z.string(),
          currency: z.string(),
          timezone_name: z.string(),
          account_status: num,
        }),
      )
    )
      .filter((r) => r.account_status === 1)
      .map((r) => ({
        id: r.account_id,
        name: r.name,
        currency: r.currency,
        timezone: r.timezone_name,
      }));
  const roots = await request(
    ads + "customers:listAccessibleCustomers",
    z.object({ resourceNames: z.array(z.string()).optional() }),
    { ...bearer(token), "developer-token": developer },
  );
  const out = new Map<string, Account>();
  let failure: unknown;
  for (const root of roots.resourceNames ?? []) {
    const login = id.parse(root.split("/")[1]);
    try {
      const [rootInfo] = await google(
        token,
        login,
        "SELECT customer.id, customer.manager, customer.status, customer.descriptive_name, customer.currency_code, customer.time_zone FROM customer LIMIT 1",
        z.object({
          customer: z.object({
            id,
            manager: z.boolean().optional(),
            status: z.string(),
            descriptiveName: z.string().optional(),
            currencyCode: z.string(),
            timeZone: z.string(),
          }),
        }),
      );
      const direct = rootInfo?.customer;
      if (!direct || direct.status !== "ENABLED") continue;
      if (!direct.manager) {
        out.set(direct.id, {
          id: direct.id,
          name: direct.descriptiveName || "Google Ads " + direct.id,
          currency: direct.currencyCode,
          timezone: direct.timeZone,
        });
        continue;
      }
      const list = await google(
        token,
        login,
        "SELECT customer_client.id, customer_client.manager, customer_client.descriptive_name, customer_client.currency_code, customer_client.time_zone FROM customer_client WHERE customer_client.status = 'ENABLED' AND customer_client.manager = FALSE",
        z.object({
          customerClient: z.object({
            id,
            descriptiveName: z.string().optional(),
            currencyCode: z.string(),
            timeZone: z.string(),
          }),
        }),
      );
      for (const { customerClient: r } of list)
        if (!out.has(r.id) || r.id === login)
          out.set(r.id, {
            id: r.id,
            name: r.descriptiveName || "Google Ads " + r.id,
            currency: r.currencyCode,
            timezone: r.timeZone,
            manager: r.id === login ? undefined : login,
          });
    } catch (e) {
      failure = e;
    }
  }
  if (failure && !out.size) throw failure;
  return [...out.values()];
}
const safe = (x?: string) => {
  try {
    if (x && new URL(x).protocol === "https:") return x;
  } catch {}
  return "";
};
const campaign = z.object({ id, name: z.string(), status: z.string() });
const metric = z.object({
  segments: z.object({ date: day }),
  campaign,
  metrics: z.object({
    clicks: num.default(0),
    impressions: num.default(0),
    costMicros: num.default(0),
  }),
});
export async function report(
  p: Provider,
  c: Credentials,
  a: Account,
  from: string,
  to: string,
): Promise<Daily[]> {
  checkConfig(p);
  id.parse(a.id);
  day.parse(from);
  day.parse(to);
  if (p === "meta") {
    const path = "act_" + a.id + "/";
    const rows = await meta(
      c.token,
      path + "insights",
      {
        level: "ad",
        time_increment: "1",
        time_range: JSON.stringify({ since: from, until: to }),
        fields:
          "date_start,campaign_id,campaign_name,adset_id,adset_name,ad_id,ad_name,impressions,clicks,spend",
      },
      z.object({
        date_start: day,
        campaign_id: id,
        campaign_name: z.string(),
        adset_id:id.optional(), adset_name:z.string().optional(),
        ad_id: id,
        ad_name: z.string(),
        impressions: num,
        clicks: num,
        spend: num,
      }),
    );
    const ids = [...new Set(rows.map((r) => r.ad_id))];
    const details = new Map<
      string,
      { status: string; preview: string; link: string }
    >();
    for (let j = 0; j < ids.length; j += 50) {
      const batch = ids.slice(j, j + 50);
      // Deleted ads can reject expansion even though their insights are valid.
      const info = await request(
        graph +
          "?" +
          new URLSearchParams({
            ids: batch.join(","),
            fields:
              "campaign{effective_status},creative{thumbnail_url,image_url,instagram_permalink_url}",
          }),
        z.record(
          z.string(),
          z.object({
            campaign: z
              .object({ effective_status: z.string().optional() })
              .optional(),
            creative: z
              .object({
                thumbnail_url: z.string().optional(),
                image_url: z.string().optional(),
                instagram_permalink_url: z.string().optional(),
              })
              .optional(),
          }),
        ),
        bearer(c.token),
      ).catch(() => null);
      if (!info) continue;
      for (const [k, d] of Object.entries(info))
        details.set(k, {
          status: d.campaign?.effective_status || "UNKNOWN",
          preview:
            safe(d.creative?.image_url) || safe(d.creative?.thumbnail_url),
          link: safe(d.creative?.instagram_permalink_url),
        });
    }
    return rows.map((r) => ({
      day: r.date_start,
      campaign_id: r.campaign_id,
      campaign_name: r.campaign_name,
      ...(r.adset_id && {ad_group_id:r.adset_id,ad_group_name:r.adset_name}),
      ad_id: r.ad_id,
      ad_name: r.ad_name,
      status: details.get(r.ad_id)?.status || "UNKNOWN",
      spend: r.spend,
      clicks: r.clicks,
      impressions: r.impressions,
      preview_url: details.get(r.ad_id)?.preview || "",
      creative_url:
        details.get(r.ad_id)?.link ||
        "https://adsmanager.facebook.com/adsmanager/manage/ads?act=" +
          a.id +
          "&selected_ad_ids=" +
          r.ad_id,
    }));
  }
  const fields =
    "segments.date, campaign.id, campaign.name, campaign.status, metrics.cost_micros, metrics.impressions, metrics.clicks";
  const where = ` WHERE segments.date BETWEEN '${from}' AND '${to}'`;
  const byCampaign = await google(
    c.token,
    a.id,
    "SELECT " + fields + " FROM campaign" + where,
    metric,
    a.manager,
  );
  const adsRows = await google(
    c.token,
    a.id,
    "SELECT " +
      fields +
      ", ad_group.id, ad_group.name, ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.ad.image_ad.image_url, ad_group_ad.ad.responsive_search_ad.headlines FROM ad_group_ad" +
      where,
    metric.extend({
      adGroup:z.object({id,name:z.string().optional()}).optional(),
      adGroupAd: z.object({
        ad: z.object({
          id,
          name: z.string().optional(),
          imageAd: z.object({ imageUrl: z.string().optional() }).optional(),
          responsiveSearchAd: z
            .object({
              headlines: z
                .array(z.object({ text: z.string().optional() }))
                .optional(),
            })
            .optional(),
        }),
      }),
    }),
    a.manager,
  );
  function row(r: z.infer<typeof metric>): Daily {
    return {
      day: r.segments.date,
      campaign_id: r.campaign.id,
      campaign_name: r.campaign.name,
      ad_id: "",
      ad_name: "Sem detalhamento de anúncio",
      status: r.campaign.status,
      spend: r.metrics.costMicros / 1e6,
      impressions: r.metrics.impressions,
      clicks: r.metrics.clicks,
      creative_url: "",
      preview_url: "",
    };
  }
  const totals = new Map(
    byCampaign.map((r) => [r.segments.date + ":" + r.campaign.id, row(r)]),
  );
  const grouped = new Map<string, Daily>();
  for (const r of adsRows) {
    const ad = r.adGroupAd.ad,
      base = row(r),
      k = base.day + ":" + base.campaign_id;
    const total = totals.get(k);
    if (total) {
      total.spend -= base.spend;
      total.impressions -= base.impressions;
      total.clicks -= base.clicks;
    }
    const prev = grouped.get(k + ":" + ad.id);
    if (prev) {
      if(prev.ad_group_id!==r.adGroup?.id){delete prev.ad_group_id;delete prev.ad_group_name}
      prev.spend += base.spend;
      prev.impressions += base.impressions;
      prev.clicks += base.clicks;
    } else
      grouped.set(k + ":" + ad.id, {
        ...base,
        ...(r.adGroup && {ad_group_id:r.adGroup.id,ad_group_name:r.adGroup.name}),
        ad_id: ad.id,
        ad_name:
          ad.name ||
          ad.responsiveSearchAd?.headlines?.[0]?.text ||
          "Anúncio " + ad.id,
        preview_url: safe(ad.imageAd?.imageUrl),
        creative_url:
          "https://ads.google.com/aw/ads?campaignId=" + base.campaign_id,
      });
  }
  for (const r of totals.values()) {
    if (r.spend < -0.00001 || r.impressions < 0 || r.clicks < 0)
      throw new ConnectorError(
        "Os totais do Google mudaram durante a leitura. Sincronize novamente.",
      );
    r.spend = Math.max(0, r.spend);
    if (r.spend > 0.000001 || r.impressions || r.clicks)
      grouped.set(r.day + ":" + r.campaign_id, r);
  }
  return [...grouped.values()];
}
