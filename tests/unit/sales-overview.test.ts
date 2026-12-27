import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SalesSection } from "@/components/results/sales-section";
import { comparable, rate, type SalesBlockDto } from "@/lib/analytics";
import { describe, expect, it } from "vitest";
import { salesOverview } from "@/server/analytics/sales";
import type { PeriodDto } from "@/lib/analytics";

const days: PeriodDto = {
  from: "2026-12-10",
  to: "2026-12-12",
  previousFrom: "2026-12-07",
  previousTo: "2026-12-09",
  timezone: "America/Sao_Paulo",
  granularity: "day",
  days: 3,
};
const sale = {
  leadId: "a",
  kind: "won" as const,
  lossReason: null,
  amountCents: 1900,
  currency: "BRL",
  occurredAt: new Date("2026-12-11T01:20:00Z"),
  source: "referido",
  operator: "Alice",
  operatorId: "u1",
};
describe("Painel comercial", () => {
  it("mantém o acumulado no fuso da empresa, sem dobrar os valores entre períodos", () => {
    const { current, previous } = salesOverview(
      [
        sale,
        { ...sale, leadId: "b", kind: "lost", occurredAt: new Date("2026-12-12T09:30:00Z") },
        { ...sale, leadId: "c", kind: "open" },
      ],
      [{ ...sale, occurredAt: new Date("2026-12-09T22:10:00Z"), amountCents: 1200 }],
      days,
      "BRL",
      true,
    );
    expect(current.map((p) => [p.bucket, p.cents, p.average, p.winRate.value])).toEqual([
      ["2026-12-10", 1900, 1900, 100],
      ["2026-12-11", 1900, 1900, 100],
      ["2026-12-12", 1900, 1900, 50],
    ]);
    expect(previous.map((p) => p.cents)).toEqual([0, 0, 1200]);
  });

  it("inclui vendas sem responsável, filtra valores em outras moedas e não serializa IDs", () => {
    const summary = salesOverview(
      [
        sale,
        { ...sale, leadId: "b", operator: null, operatorId: null, amountCents: null, source: null },
        { ...sale, leadId: "c", operator: null, operatorId: "inativo", currency: "USD", source: "inválido" },
        { ...sale, leadId: "d", operator: "Alice", operatorId: "u2", amountCents: 1400, source: "organico" },
      ],
      [],
      days,
      "BRL",
      true,
    );
    expect(summary.current.at(-1)).toMatchObject({ won: 4, cents: 3300, average: 1650 });
    expect(summary.sources).toEqual([
      { label: "Não identificada", won: 2 },
      { label: "Indicação", won: 1 },
      { label: "Conteúdo orgânico", won: 1 },
    ]);
    expect(summary.operators).toEqual([
      { name: "Alice", won: 1, cents: 1900 },
      { name: "Alice", won: 1, cents: 1400 },
      { name: null, won: 2, cents: 0 },
    ]);
  });

  it("omite pessoas e origem do relatório sem acesso a atribuição", () => {
    const summary = salesOverview([sale], [], days, "BRL", false);
    expect(Object.keys(summary)).toEqual(["current", "previous"]);
    expect(JSON.stringify(summary)).not.toMatch(/Alice|Indicação|u1/);
  });

  it("mantém os meses vazios sem inventar uma taxa ou ticket", () => {
    const summary = salesOverview(
      [],
      [],
      { ...days, from: "2026-10-01", days: 73, granularity: "month" },
      "BRL",
      true,
    );
    expect(summary.current.map((p) => [p.bucket, p.average, p.winRate.value])).toEqual([
      ["2026-10", null, null],
      ["2026-11", null, null],
      ["2026-12", null, null],
    ]);
    expect(summary.operators).toEqual([]);
    expect(summary.sources).toEqual([]);
  });
});

function renderSummary(attribution: boolean) {
  const data: SalesBlockDto = {
    period: days,
    overview: salesOverview([sale], [], days, "BRL", attribution),
    kpis: {
      newLeads: comparable(1, 0),
      won: comparable(1, 0),
      lost: comparable(0, 0),
      wonCents: comparable(1900, 0),
      avgTicketCents: 1900,
      winRate: rate(1, 1),
    },
    pipeline: { openCents: 0, withoutAmount: 0, otherCurrency: 0 },
    series: [],
    funnel: [],
    timing: [],
    lossReasons: [],
    timeToWinDays: null,
    completeFrom: null,
    empty: false,
  };
  return renderToStaticMarkup(
    createElement(SalesSection, {
      data,
      loading: false,
      error: null,
      currency: "BRL",
      onSources: () => {},
    }),
  );
}

it("permite abrir os dados do gráfico e mostra a origem somente com a atribuição", () => {
  const report = renderSummary(true);
  expect(report).toContain("Vendas acumuladas por período");
  expect(report).toContain("Ver dados");
  expect(report).toContain("Ver anúncios");
  expect(report).toContain("Alice");
  expect(report).toContain("Indicação");
  const restricted = renderSummary(false);
  expect(restricted).toContain("Evolução das vendas");
  expect(restricted).not.toMatch(/Ver anúncios|Alice|Indicação|Origem das vendas|Vendas por pessoa/);
});
