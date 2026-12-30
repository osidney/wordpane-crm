import { describe, it, expect } from "vitest";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EmailReports } from "@/components/email-marketing/reports";
import type { Report, Stats } from "@/lib/email-marketing/campaign";

const stats: Stats = {
  total: 100,
  sent: 98,
  accepted: 97,
  delivered: 72,
  opens: 55,
  clicks: 18,
  unsubs: 3,
  bounces: 1,
  complaints: 1,
  skipped: 1,
  failed: 1,
  unknown: 0,
  pending: 0,
  deals: 4,
  sales: 1,
  cents: 12900,
};
const campaign: Report = {
  campaign: {
    id: "a01",
    name: "Kit especial",
    listName: "Ativos",
    state: "review",
    updatedAt: "2026-06-04T18:00:00Z",
    revision: 2,
    scheduledAt: null,
    decisionAt: null,
    mode: "subject",
    metric: "clicks",
    subjects: ["Olá", "Seleção", "Seu presente"],
    hours: 24,
    winner: null,
  },
  stats,
  variants: [stats, stats, stats],
  sales: [
    {
      campaignId: "a01",
      leadId: "of1",
      contact: "Cliente Teste",
      product: "Pacote de serviços",
      won: "2026-06-05T11:00:00Z",
      click: "2026-06-04T19:00:00Z",
      created: "2026-06-04T19:20:00Z",
      sent: "2026-06-04T18:00:00Z",
      variant: 0,
      cents: 12900,
    },
  ],
  days: [{ date: "2026-06-04", clicks: 18, opens: 55 }],
  links: [{ url: "https://loja.example/revista", clicks: 16 }],
};
const noop = () => {};
const render = (props: Partial<ComponentProps<typeof EmailReports>> = {}) =>
  renderToStaticMarkup(
    createElement(EmailReports, {
      items: [campaign],
      currency: "BRL",
      selected: "a01",
      includeSales: true,
      view: "results",
      onReport: noop,
      onNew: noop,
      onCampaigns: noop,
      ...props,
    }),
  );
describe("E-mail marketing • resultados e conversões", () => {
  it("separa aceites SMTP das confirmações e calcula valores em centavos", () => {
    const html = render();
    for (const text of [
      "Aceitos pelo SMTP",
      "97",
      "72 com entrega confirmada",
      "Entregas confirmadas",
      "R$",
      "129,00",
      "Escolher versão em Campanhas",
      "Seu presente",
      "https://loja.example/revista",
      "Cliente Teste",
      "/results?tab=email-marketing",
    ])
      expect(html).toContain(text);
  });
  it("agrupa produtos e abre o relatório da campanha no painel comercial", () => {
    const html = render({ view: "crm", currency: "USD" });
    for (const text of ["Pacote de serviços", "25%", "US$", "129,00", "/email-marketing?campanha=a01"])
      expect(html).toContain(text);
  });
  it("trata campanhas sem interações e não inventa números com dados ausentes", () => {
    const zero = Object.fromEntries(Object.keys(stats).map((k) => [k, 0])) as Stats;
    const props = {
      items: [{ ...campaign, stats: zero, sales: [], links: [], days: [], variants: [zero, zero, zero] }],
    };
    const html = render({ ...props, view: "overview" });
    expect(html).toContain("primeiro clique");
    for (const doc of [html, render(props), render({ ...props, view: "crm" })])
      expect(doc).not.toMatch(/NaN|Infinity|undefined/);
    expect(render({ items: [], selected: null })).toContain("Criar campanha");
    expect(render({ selected: "inexistente" })).toContain("Campanha indisponível");
  });
  it("não revela clientes, receita ou vendas a quem não vê o funil", () => {
    for (const view of ["overview", "results", "crm"] as const) {
      const html = render({ view, includeSales: false });
      expect(html).not.toMatch(
        /Cliente Teste|Vendas ganhas|Receita atribuída|Pacote de serviços|R\$|\/results\?/,
      );
    }
  });
  it("soma o histórico no gráfico sem perder o dia de Brasília", () => {
    const second = { ...campaign, campaign: { ...campaign.campaign, id: "b04" } };
    const html = render({ view: "overview", items: [campaign, second] });
    expect(html).toContain("04/06, 36 Cliques únicos");
    expect(html).toContain("258,00");
  });
});
