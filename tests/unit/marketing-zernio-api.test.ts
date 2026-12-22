import { it, expect, afterEach, beforeEach, vi } from "vitest";
import {
  discoverZernio,
  reportZernio,
} from "@/server/marketing/connectors/zernio";
import { providers } from "@/lib/marketing";
const request = vi.fn<typeof fetch>();
beforeEach(() => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "0");
  vi.stubGlobal("fetch", request.mockReset());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
const token = "example";
const metric = { date: "2026-11-01", spend: 7.5, clicks: 3, impressions: 111 };
const account = {
  id: "123",
  manager: "abc",
  currency: "BRL",
  timezone: "UTC",
  name: "A",
};
const get = () =>
  reportZernio("meta", token, account, metric.date, metric.date);
const campaign = {
  platformCampaignId: "c",
  campaignName: "C",
  platformAdAccountId: "act_123",
  platform: "facebook",
  currency: "BRL",
  daily: [metric],
  adSets: [
    {
      ads: [
        {
          platformAdId: "a",
          name: "A",
          creative: { thumbnailUrl: "javascript:alert(1)" },
          daily: [{ ...metric, spend: 5 }],
        },
      ],
    },
  ],
};
const pagination = { page: 1, pages: 1, total: 1 };
it("discovers only granted ad accounts, pages and deduplicates", async () => {
  request
    .mockResolvedValueOnce(
      Response.json({
        accounts: [
          { _id: "social", platform: "instagram" },
          { _id: "abc", platform: "metaads" },
        ],
        pagination: { nextCursor: "xyz" },
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        accounts: [
          { id: "act_123", name: "A", currency: "BRL" },
          { id: "456", currency: "BRL", selected: false },
        ],
      }),
    )
    .mockResolvedValueOnce(
      Response.json({ accounts: [{ _id: "other", platform: "metaads" }] }),
    )
    .mockResolvedValueOnce(
      Response.json({ accounts: [{ id: "act_123", currency: "BRL" }] }),
    );
  expect(await discoverZernio(token)).toEqual([
    { ...account, provider: "meta" },
  ]);
  expect(request.mock.calls[1]?.[0]).toContain("inScopeOnly=true");
  expect(request.mock.calls[2]?.[0]).toContain("cursor=xyz");
});
it.each(providers)(
  "reads daily ad rows and reconciles capped ads for %s",
  async (p) => {
    const id = p === "meta" ? "act_123" : "123";
    request
      .mockResolvedValueOnce(
        Response.json({ accounts: [{ _id: "abc", platform: p + "ads" }] }),
      )
      .mockResolvedValueOnce(
        Response.json({ accounts: [{ id, name: "A", currency: "BRL" }] }),
      )
      .mockResolvedValueOnce(
        Response.json({
          campaigns: [
            {
              ...campaign,
              platform: p === "x" ? "twitter" : p === "meta" ? "facebook" : p,
              platformAdAccountId: id,
            },
          ],
          pagination,
        }),
      );
    const [a] = await discoverZernio(token);
    expect(a).toEqual({ ...account, provider: p });
    const rows = await reportZernio(p, token, a!, metric.date, metric.date);
    expect(rows).toMatchObject([
      { campaign_id: "c", ad_id: "a", ad_name: "A", spend: 5, preview_url: "" },
      { ad_id: "", spend: 2.5 },
    ]);
    const [url, options] = request.mock.calls[2]!;
    expect(String(url)).toContain("adAccountId=" + id);
    expect(String(url)).toContain("dailyLevel=ad");
    expect(String(url)).not.toContain(token);
    expect(options?.headers).toEqual({ Authorization: "Bearer " + token });
  },
);
it("paginates with stable ids", async () => {
  request
    .mockResolvedValueOnce(
      Response.json({
        campaigns: [campaign],
        pagination: { page: 1, pages: 2, total: 2 },
      }),
    )
    .mockResolvedValueOnce(
      Response.json({
        campaigns: [{ ...campaign, platformCampaignId: "two" }],
        pagination: { page: 2, pages: 2, total: 2 },
      }),
    );
  expect((await get()).map((r) => r.campaign_id)).toEqual([
    "c",
    "c",
    "two",
    "two",
  ]);
});
it.each([
  { currency: "USD" },
  { platform: "amazon" },
  { platformAdAccountId: "act_456" },
  { daily: [] },
  { daily: [{ ...metric, spend: 1 }] },
])("refuses mixed or inconsistent data %j", async (change) => {
  request.mockResolvedValueOnce(
    Response.json({ campaigns: [{ ...campaign, ...change }], pagination }),
  );
  await expect(get()).rejects.toThrow(/inconsistentes/);
});
it.each([202, 403, 429, 500])(
  "refuses partial reports or error responses %s without leaking secrets",
  async (status) => {
    request.mockResolvedValueOnce(Response.json({ secret: token }, { status }));
    await expect(get()).rejects.toThrow(/^((?!example).)*$/);
  },
);
it("respects simulator guard", async () => {
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR", "1");
  await expect(get()).rejects.toThrow(/simulador/);
  await expect(discoverZernio(token)).rejects.toThrow(/simulador/);
  expect(request).not.toHaveBeenCalled();
});

it("separa autorizações de publicidade de perfis, canais e e-mails", async () => {
  const { zernioAdsProvider } = await import("@/lib/marketing");
  for (const p of providers) expect(zernioAdsProvider(p+"ads")).toBe(p);
  for (const p of ["google","googlebusiness","gmail","instagram","facebook","tiktok","linkedin"])
    expect(zernioAdsProvider(p)).toBeUndefined();
});
