import { it, expect } from "vitest";
import { campaignCsv, readSegments, rate } from "@/lib/paid-dashboard";
import {
  buildReport,
  empty,
  type MediaRow,
  type Deal,
} from "@/server/marketing/analytics/report";
const day = "2026-12-21";
const row: MediaRow = {
  day,
  provider: "google",
  account_id: "123",
  campaign_id: "42",
  campaign_name: "=1+1",
  ad_id: "",
  ad_name: "",
  status: "",
  creative_url: null,
  preview_url: null,
  spend: 100,
  impressions: 1000,
  clicks: 40,
};
const deal: Deal = {
  id: "42",
  contact_id: "a",
  name: "Privado",
  day,
  hour: 12,
  won: true,
  amount: 120,
  qualified: true,
  conversations: 0,
  conversation_id: null,
  source_id: null,
  proposals: 0,
  paid: 100,
  ad_origin: { utm_source: "google", utm_campaign: "42" },
};
it("agrupa somente leads atribuídos na conta e no intervalo correto", () => {
  const report = buildReport(
    [row],
    [
      ...Array.from({ length: 260 }, () => deal),
      { ...deal, hour: 2, ad_origin: null },
      { ...deal, day: "2026-12-20" },
    ],
    day,
    day,
    "BRL",
  );
  expect(report.leads.length).toBe(250);
  expect(report.heat?.[21]).toBe(260);
  expect(report.heat?.reduce((a, b) => a + b)).toBe(260);
  expect(buildReport([row], [deal], day, day, "BRL", "meta").heat?.[21]).toBe(
    0,
  );
});
it("mantém ausências e zeros distintos nos custos", () => {
  expect(rate(empty(), "CTR")).toBeNull();
  const m = { ...empty(), ...row };
  expect(rate(m, "CTR")).toBe(4);
  expect(rate(m, "CPM")).toBe(100);
  expect(rate(m, "CPC")).toBe(2.5);
  expect(rate(m, "CPL")).toBeNull();
  expect(rate({ ...m, spend: 0 }, "CPC")).toBe(0);
});
it("valida período, dimensões e duplicatas no detalhamento", () => {
  const header = "data;dimensao;categoria;cliques\n";
  const record = day + ";regiao;São Paulo;33";
  expect(readSegments(header + record, day, day)[0]?.clicks).toBe(33);
  for (const l of [
    record + "\n" + record,
    "2026-12-22;regiao;SP;1",
    day + ";cidade;SP;10",
    day + ";regiao;SP;-2",
    day + ";regiao;SP;2.2",
  ])
    expect(() => readSegments(header + l, day, day)).toThrow();
});
it("exporta só agregados e neutraliza fórmulas", () => {
  const csv = campaignCsv(buildReport([row], [deal], day, day, "BRL"));
  expect(csv).toContain("'=1+1");
  expect(csv).not.toContain("Privado");
});
