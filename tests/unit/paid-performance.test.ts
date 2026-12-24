import { it, expect } from "vitest";
import { paidRows, trackingLink } from "@/lib/paid-performance";
import {
  buildReport,
  type Deal,
  type MediaRow,
} from "@/server/marketing/analytics/report";
const day = "2026-12-24";
const row: MediaRow = {
  provider: "meta",
  campaign_id: "c",
  campaign_name: "Teste",
  account_id: "a",
  ad_id: "ad",
  ad_name: "Criativo",
  status: "active",
  day,
  ad_group_id: "g",
  ad_group_name: "Conjunto",
  audience_name: "Clientes",
  spend: 100,
  impressions: 200,
  clicks: 30,
  creative_url: null,
  preview_url: null,
};
const lead: Deal = {
  id: "l",
  contact_id: "test",
  name: "Teste",
  day,
  source_id: "ad",
  conversation_id: null,
  conversations: 1,
  ad_origin: null,
  won: true,
  qualified: true,
  amount: 300,
  paid: 50,
  proposals: 1,
};
it("lista todos os leads para conversões sem perder o limite do resumo", () => {
  const leads = Array.from({ length: 301 }, (_, i) => ({
    ...lead,
    id: String(i),
  }));
  expect(buildReport([row], leads, day, day, "BRL").leads.length).toBe(250);
  const full = buildReport(
    [row],
    leads,
    day,
    day,
    "BRL",
    undefined,
    undefined,
    Infinity,
  );
  expect(full.leads.length).toBe(301);
  expect(full.totals.sales).toBe(301);
});
it("separa o valor vendido e o recebido e não multiplica despesas", () => {
  const data = buildReport(
    [row, { ...row, ad_id: "outro", spend: 80 }],
    [lead],
    day,
    day,
    "BRL",
  );
  for (const view of ["channel", "campaign", "audience", "group"] as const)
    expect(paidRows(data, view)).toMatchObject([
      { revenue: 300, paid: 50, spend: 180, leads: 1, sales: 1 },
    ]);
});
it("não atribui gasto de campanha a um público informado apenas pelo link", () => {
  const data = buildReport(
    [{ ...row, audience_name: null }],
    [{ ...lead, ad_origin: { audience_name: "Teste" } }],
    day,
    day,
    "BRL",
  );
  expect(paidRows(data, "audience")).toMatchObject([
    { name: "Teste", tracked: false, leads: 1 },
  ]);
});
it("preserva o endereço e elimina parâmetros antigos sem permitir credenciais na URL", () => {
  const link = trackingLink(
    "https://crm.test/?offer=x&utm_content=old#buy",
    "google",
    "23",
    "",
    "42",
    "Testes A",
  );
  expect(link).toBe(
    "https://crm.test/?offer=x&utm_source=google&utm_medium=cpc&utm_campaign=23&ad_group_id=42&audience_name=Testes+A#buy",
  );
  for (const url of [
    "javascript:alert(1)",
    "http://crm.test",
    "https://user:secret@crm.test",
  ])
    expect(trackingLink(url, "meta", "c", "", "", "")).toBe("");
});
