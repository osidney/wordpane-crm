import { z } from "zod";
import { ZERNIO_BASE } from "@/server/zernio";

export const siteQuery = z.object({
  source: z.enum(["googleanalytics", "googlesearchconsole"]),
  days: z.union([z.literal(7), z.literal(30), z.literal(90)]),
  key: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  accountId: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,128}$/)
    .optional(),
  inspectionUrl: z
    .string()
    .url()
    .max(2048)
    .regex(/^https?:\/\//)
    .optional(),
});
export type SiteQuery = z.infer<typeof siteQuery>;
type Item = { id: string; label: string };
export type SiteReport = {
  totals: { label: string; value: string }[];
  groups: {
    title: string;
    unavailable?: boolean;
    rows: { name: string; detail: string; inspect?: boolean }[];
  }[];
  notes: string[];
};
export type SiteResponse = {
  keys?: Item[];
  sites?: Item[];
  report?: SiteReport;
  error?: string;
  inspection?: string;
};
class SiteError extends Error {}
export function siteMessage(error: unknown) {
  return error instanceof SiteError
    ? error.message
    : "Não foi possível carregar o relatório. Confira as permissões da propriedade e tente novamente.";
}

async function request(
  token: string,
  path: string,
  body?: unknown,
): Promise<unknown> {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1")
    throw new SiteError("O simulador local bloqueia consultas externas.");
  const r = await fetch(ZERNIO_BASE + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(13000),
    redirect: "error",
    cache: "no-store",
  });
  if (!r.ok)
    throw new SiteError(
      r.status === 429
        ? "Limite de consultas atingido. Aguarde antes de atualizar."
        : r.status === 401 || r.status === 403
          ? "Confira a autorização de leitura da conta na Zernio."
          : "Falha ao consultar o Google pela Zernio. Verifique a conexão e tente novamente.",
    );
  return r.json();
}

const accounts = z.object({
  accounts: z.array(
    z.object({
      _id: z.string(),
      platform: z.string(),
      displayName: z.string().nullish(),
      username: z.string().nullish(),
      isActive: z.boolean().optional(),
    }),
  ),
  pagination: z.object({ nextCursor: z.string().nullish() }).optional(),
});
async function properties(token: string, source: SiteQuery["source"]) {
  const query = new URLSearchParams({
    platform: source,
    category: "analytics",
    limit: "100",
    status: "connected",
  });
  const result: Item[] = [];
  for (let n = 0; n < 30; n++) {
    const page = accounts.parse(await request(token, "/accounts?" + query));
    for (const a of page.accounts) {
      if (a.platform === source && a.isActive !== false)
        result.push({
          id: a._id,
          label:
            (a.displayName || a.username || "Propriedade") +
            " · " +
            a._id.slice(-6),
        });
    }
    const cursor = page.pagination?.nextCursor;
    if (!cursor) return result;
    query.set("cursor", cursor);
  }
  throw new SiteError(
    "Há muitas propriedades. Use uma chave específica para este perfil.",
  );
}
const number = (v: number) =>
  v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const percent = (v: number) => number(v * 100) + "%";
const ga = z.object({
  accountId: z.string(),
  rows: z
    .array(
      z.object({
        dimensionValues: z.array(z.object({ value: z.string() })).optional(),
        metricValues: z.array(
          z.object({
            value: z.string().min(1).pipe(z.coerce.number<string>().finite()),
          }),
        ),
      }),
    )
    .optional(),
});
async function analytics(token: string, { accountId, days }: SiteQuery) {
  async function read(metrics: string[], dimension?: string, live = false) {
    const body = live
      ? { accountId, metrics }
      : {
          accountId,
          metrics,
          dateRanges: [{ startDate: days + "daysAgo", endDate: "yesterday" }],
          ...(dimension
            ? {
                dimensions: [dimension],
                limit: 10,
                orderBys: [{ metric: { metricName: metrics[0] }, desc: true }],
              }
            : {}),
        };
    const result = ga.parse(
      await request(
        token,
        "/analytics/googleanalytics/" + (live ? "realtime" : "report"),
        body,
      ),
    );
    if (result.accountId !== accountId) throw new Error();
    return (result.rows ?? []).map((row) => {
      if (row.metricValues.length !== metrics.length) throw new Error();
      return {
        name: row.dimensionValues?.[0]?.value || "Sem identificação",
        values: row.metricValues.map((v) => v.value),
      };
    });
  }
  const notes = [
    "Período encerrado ontem no fuso da propriedade. Relatórios podem levar até 10 minutos para atualizar.",
  ];
  const [summary, live, ...groups] = await Promise.all([
    read(["activeUsers", "sessions", "engagementRate", "keyEvents"]),
    read(["activeUsers"], undefined, true).catch(() => null),
    read(["sessions", "engagementRate"], "sessionSourceMedium").catch(
      () => null,
    ),
    read(["screenPageViews", "activeUsers"], "pagePath").catch(() => null),
    read(["sessions", "engagementRate"], "deviceCategory").catch(() => null),
    read(["eventCount", "keyEvents"], "eventName").catch(() => null),
  ]);
  const values = summary[0]?.values;
  if (!live)
    notes.push("Tempo real indisponível. Atualize para consultar novamente.");
  if (values && values[1]! > 0 && values[3] === 0)
    notes.push(
      "Há sessões sem eventos principais registrados. Verifique a configuração de conversões no GA4.",
    );
  const totals = [
    "Usuários ativos",
    "Sessões",
    "Engajamento",
    "Eventos principais",
  ].map((label, i) => ({
    label,
    value: values ? (i === 2 ? percent : number)(values[i]!) : "—",
  }));
  totals.push({
    label: "Ativos em tempo real",
    value: live ? number(live[0]?.values[0] ?? 0) : "—",
  });
  return {
    notes,
    totals,
    groups: groups.map((items, i) => ({
      title: [
        "Origem / mídia",
        "Páginas mais vistas",
        "Dispositivos",
        "Eventos",
      ][i]!,
      unavailable: items === null,
      rows: (items ?? []).map(({ name, values: [a, b] }) => ({
        name,
        detail:
          i === 1
            ? number(a!) + " visualizações · " + number(b!) + " usuários"
            : i === 3
              ? number(a!) + " ocorrências · " + number(b!) + " principais"
              : number(a!) + " sessões · " + percent(b!) + " engajamento",
      })),
    })),
  };
}
const searchRows = z.object({
  meta: z.object({ accountId: z.string() }),
  data: z.array(
    z.object({
      keys: z.array(z.string()).optional(),
      clicks: z.number(),
      impressions: z.number(),
      position: z.number(),
      ctr: z.number(),
    }),
  ),
});
const sitemaps = z.object({
  data: z.array(
    z.object({
      path: z.string(),
      isPending: z.boolean().optional(),
      warnings: z.string().optional(),
      errors: z.string().optional(),
    }),
  ),
});
async function search(token: string, { accountId, days }: SiteQuery) {
  const day = new Date().toLocaleDateString("sv-SE", {
    timeZone: "America/Los_Angeles",
  });
  function ago(n: number) {
    return new Date(Date.parse(day) - 86400000 * n).toISOString().slice(0, 10);
  }
  async function read(dimension?: string) {
    const result = searchRows.parse(
      await request(token, "/analytics/googlesearchconsole/search-analytics", {
        accountId,
        fromDate: ago(days),
        toDate: ago(1),
        dataState: "all",
        rowLimit: 10,
        ...(dimension ? { dimensions: [dimension] } : {}),
      }),
    );
    if (result.meta.accountId !== accountId) throw new Error();
    return result.data;
  }
  const [summary, queries, pages, maps] = await Promise.all([
    read(),
    read("query").catch(() => null),
    read("page").catch(() => null),
    request(
      token,
      "/analytics/googlesearchconsole/sitemaps?accountId=" + accountId,
    )
      .then((r) => sitemaps.parse(r).data)
      .catch(() => null),
  ]);
  const notes = [
    "Período encerrado ontem no horário do Pacífico. Os dias mais recentes podem ter dados parciais.",
  ];
  if (!maps)
    notes.push("Sitemaps indisponíveis. Atualize para consultar novamente.");
  const top = summary[0];
  const opportunity = (queries ?? [])
    .filter((row) => row.position > 3 && row.position <= 10)
    .sort((a, b) => b.impressions - a.impressions)[0];
  if (opportunity)
    notes.push(
      "Revise o título e o conteúdo da página para “" +
        opportunity.keys?.[0] +
        "”, com posição média " +
        number(opportunity.position) +
        " entre os principais termos.",
    );
  const totals = ["Cliques", "Impressões", "CTR", "Posição média"].map(
    (label, i) => ({
      label,
      value: top
        ? [
            number(top.clicks),
            number(top.impressions),
            percent(top.ctr),
            number(top.position),
          ][i]!
        : "—",
    }),
  );
  const groups: SiteReport["groups"] = [queries, pages].map((items, i) => ({
    title: i ? "Páginas na busca" : "Termos de pesquisa",
    unavailable: items === null,
    rows: (items ?? []).map((row) => ({
      name: row.keys?.[0] || "Sem identificação",
      detail:
        number(row.clicks) +
        " cliques · " +
        number(row.impressions) +
        " impressões · CTR " +
        percent(row.ctr) +
        " · posição " +
        number(row.position),
      inspect: i === 1 && /^https?:/.test(row.keys?.[0] ?? ""),
    })),
  }));
  if (maps)
    groups.push({
      title: "Sitemaps",
      rows: maps.map((m) => ({
        name: m.path,
        detail: m.isPending
          ? "Processamento pendente"
          : (m.errors ?? "—") + " erros · " + (m.warnings ?? "—") + " avisos",
      })),
    });
  return { notes, totals, groups };
}
export async function siteData(
  token: string,
  q: SiteQuery,
): Promise<SiteResponse> {
  const sites = await properties(token, q.source);
  if (!q.accountId) return { sites };
  if (!sites.some((s) => s.id === q.accountId))
    throw new SiteError("Selecione uma propriedade autorizada nesta conexão.");
  if (q.inspectionUrl && q.source === "googlesearchconsole") {
    const r = z
      .object({
        meta: z.object({ accountId: z.string() }),
        data: z.object({
          result: z.object({
            indexStatusResult: z
              .object({ coverageState: z.string().optional() })
              .optional(),
          }),
        }),
      })
      .parse(
        await request(token, "/analytics/googlesearchconsole/url-inspection", {
          accountId: q.accountId,
          inspectionUrl: q.inspectionUrl,
          languageCode: "pt-BR",
        }),
      );
    if (r.meta.accountId !== q.accountId) throw new Error();
    return {
      inspection:
        r.data.result.indexStatusResult?.coverageState ||
        "Situação de indexação indisponível.",
    };
  }
  return {
    report:
      q.source === "googleanalytics"
        ? await analytics(token, q)
        : await search(token, q),
  };
}
