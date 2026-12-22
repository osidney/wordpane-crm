import { vi, expect, it, beforeEach, afterEach } from "vitest";
import { chatJson } from "@/lib/ai";
vi.mock("@/lib/ai", () => ({
  chatJson: vi.fn(async () => ({ ok: true, data: { summary: "Pronto" } })),
}));
import {
  siteInsightsAction,
  siteAnalysis,
} from "@/server/marketing/site-actions";
import { marketingOwner } from "@/server/marketing/access";
vi.mock("@/server/marketing/access", () => ({
  marketingOwner: vi.fn(async () => ({ organizationId: "org" })),
}));
vi.mock("@/server/zernio/saved-keys", () => ({
  savedKeys: async (org: string) =>
    org === "org"
      ? [{ id: "a".repeat(64), label: "Perfil", token: "private" }]
      : [],
}));
vi.mock("@/lib/rate-limit", () => ({
  checkRateLimit: () => ({ allowed: true }),
}));
const net = vi.fn();
const ga = {
  source: "googleanalytics",
  days: 7,
  key: "a".repeat(64),
  accountId: "analytics",
} as const;
const seo = {
  ...ga,
  source: "googlesearchconsole",
  accountId: "search",
} as const;
const accounts = {
  accounts: [
    { platform: ga.source, _id: "analytics", displayName: "GA" },
    { platform: seo.source, _id: "search", username: "Site" },
  ],
};
beforeEach(() => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubGlobal("fetch", net);
  net.mockReset().mockResolvedValueOnce(Response.json(accounts));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("restringe acesso, oculta o segredo e bloqueia o simulador", async () => {
  vi.mocked(marketingOwner).mockResolvedValueOnce(null);
  expect((await siteInsightsAction(ga)).error).toBeTruthy();
  expect(await siteInsightsAction({ ...ga, key: undefined })).toEqual({
    keys: [{ id: ga.key, label: "Perfil" }],
  });
  expect(
    (await siteInsightsAction({ ...ga, key: "b".repeat(64) })).error,
  ).toBeTruthy();
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  expect((await siteInsightsAction(ga)).report?.notes[0]).toContain(
    "Simulador",
  );
  expect(net).not.toHaveBeenCalled();
});
it("filtra contas por produto e verifica a propriedade antes de consultar", async () => {
  expect(
    (await siteInsightsAction({ ...ga, accountId: undefined })).sites,
  ).toHaveLength(1);
  net.mockResolvedValueOnce(Response.json(accounts));
  expect(
    (await siteInsightsAction({ ...ga, accountId: seo.accountId })).error,
  ).toContain("autorizada");
  expect(net).toHaveBeenCalledTimes(2);
});
it("consulta o total GA4 sem somar usuários das dimensões", async () => {
  net.mockImplementation(async (_url, opts) => {
    const body = JSON.parse(opts.body);
    return Response.json({
      accountId: "analytics",
      rows: [
        {
          metricValues: body.metrics.map((m: string) => ({
            value: m === "engagementRate" ? "0.82" : "34",
          })),
        },
      ],
    });
  });
  const { report } = await siteInsightsAction(ga);
  expect(report?.totals.map((k) => k.value)).toEqual([
    "34",
    "34",
    "82%",
    "34",
    "34",
  ]);
  expect(report?.groups).toHaveLength(4);
  expect(JSON.parse(net.mock.calls[1]![1].body).dateRanges[0].startDate).toBe(
    "7daysAgo",
  );
});
it("consulta termos, páginas, sitemaps e indexação", async () => {
  net.mockImplementation(async (url) =>
    Response.json({
      meta: { accountId: "search" },
      data: url.includes("sitemaps")
        ? [{ path: "/sitemap.xml" }]
        : [
            {
              keys: ["termo"],
              clicks: 2,
              impressions: 100,
              ctr: 0.02,
              position: 4,
            },
          ],
    }),
  );
  const { report } = await siteInsightsAction(seo);
  expect(report?.totals.map((t) => t.value)).toEqual(["2", "100", "2%", "4"]);
  expect(report?.notes[1]).toContain("termo");
  expect(report?.groups[2]?.rows[0]?.name).toBe("/sitemap.xml");
  net.mockResolvedValueOnce(Response.json(accounts)).mockResolvedValueOnce(
    Response.json({
      meta: { accountId: "search" },
      data: { result: { indexStatusResult: { coverageState: "Indexada" } } },
    }),
  );
  expect(
    (
      await siteInsightsAction({
        ...seo,
        inspectionUrl: "https://example.org/",
      })
    ).inspection,
  ).toBe("Indexada");
});
it("não exibe erros brutos de provedor", async () => {
  net.mockResolvedValueOnce(new Response("private", { status: 429 }));
  const { error } = await siteInsightsAction(seo);
  expect(error).toContain("Limite");
  expect(error).not.toContain("private");
});
it("envia apenas totais numéricos após confirmação e mantém a simulação offline", async () => {
  const q = {
    ...seo,
    confirmed: true,
    values: ["5", "100", "5%", "6,5"],
    page: "/secreto",
  };
  await siteAnalysis({ ...q, confirmed: false });
  await siteAnalysis({ ...q, values: ["consulta", "100", "5%", "6,5"] });
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  expect(await siteAnalysis(q)).toContain("Simulação");
  expect(chatJson).not.toHaveBeenCalled();
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  expect(await siteAnalysis(q)).toBe("Pronto");
  expect(JSON.stringify(vi.mocked(chatJson).mock.calls[0]?.[1])).not.toContain(
    "secreto",
  );
});
it("preserva totais mesmo se uma dimensão do GA4 falhar", async () => {
  net
    .mockResolvedValueOnce(
      Response.json({
        accountId: "analytics",
        rows: [
          {
            metricValues: ["10", "20", "0.5", "3"].map((value) => ({ value })),
          },
        ],
      }),
    )
    .mockImplementation(async () => new Response("", { status: 429 }));
  const { report } = await siteInsightsAction(ga);
  expect(report?.totals[0]?.value).toBe("10");
  expect(report?.groups[0]?.unavailable).toBe(true);
  expect(report?.totals.at(-1)?.value).toBe("—");
});
