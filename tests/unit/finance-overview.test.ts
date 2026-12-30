import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RecurringDashboard } from "@/components/asaas/recurring-dashboard";
import { FinanceOverview } from "@/components/asaas/finance-overview";
import { financeTotals, monthSeries, receivedByOrigin } from "@/lib/finance-overview";
import type { FinanceRow } from "@/lib/finance-ledger";

function invoice(
  state: FinanceRow["state"],
  cents: number,
  overrides: Partial<FinanceRow> = {},
): FinanceRow {
  return {
    id: "pay_demo",
    kind: "Avulsa",
    origin: "CRM",
    name: "Cliente",
    title: "Serviço",
    state,
    cents,
    due: "2028-02-02",
    invoice: null,
    subscription: null,
    lead: null,
    ...overrides,
  };
}

describe("Visão geral do Financeiro", () => {
  it("inclui os atrasos uma vez e separa valores ainda a compensar", () => {
    const { amounts, counts } = financeTotals([
      invoice("open", 100),
      invoice("overdue", 200),
      invoice("received", 500),
      invoice("confirmed", 10),
      invoice("cancelled", 600),
      invoice("refunded", 100),
      invoice("review", 700),
      invoice("failed", 100),
      invoice("preparing", 500),
    ]);
    expect(amounts).toEqual({
      all: 810,
      received: 500,
      confirmed: 10,
      pendentes: 300,
      overdue: 200,
    });
    expect(counts).toEqual({ all: 4, received: 1, confirmed: 1, pendentes: 2, overdue: 1 });
  });

  it("atribui cada recebimento a uma fonte, incluindo o pedido de origem", () => {
    expect(
      receivedByOrigin([
        invoice("received", 40, { origin: "Proposta" }),
        invoice("received", 10, { origin: "Asaas", kind: "Recorrente" }),
        invoice("received", 20),
        invoice("received", 2, { origin: "Asaas" }),
        invoice("received", 30, { origin: "Cardápio" }),
        invoice("confirmed", 100, { origin: "Cardápio" }),
      ]),
    ).toEqual([
      { origin: "Proposta", cents: 40 },
      { origin: "Cardápio", cents: 30 },
      { origin: "Direta", cents: 22 },
      { origin: "Assinatura", cents: 10 },
    ]);
  });

  it("desenha o acumulado mensal por vencimento, inclusive em ano bissexto", () => {
    const series = monthSeries(
      [
        invoice("received", 10),
        invoice("received", 20, { due: "2028-02-29" }),
        invoice("received", 100, { due: "2028-01-31", receivedOn: "2028-02-11" }),
        invoice("confirmed", 100),
      ],
      "2028-02-25",
    );
    expect(series).toHaveLength(29);
    expect([series[0], series[1], series[27], series[28]]).toEqual([0, 10, 10, 30]);
    expect(monthSeries([], "2027-02-28")).toEqual(Array(28).fill(0));
  });

  it("abre uma cobrança ou o filtro correspondente sem duplicar a gestão do cardápio", () => {
    const html = renderToStaticMarkup(
      createElement(FinanceOverview, {
        data: {
          today: "2028-02-25",
          environment: "sandbox",
          simulated: true,
          choices: [],
          failures: [],
          rows: [
            invoice("overdue", 100),
            invoice("received", 50, { id: "pay_2", origin: "Cardápio" }),
          ],
        },
      }),
    );
    expect(html).toContain("cobranca=pay_demo");
    expect(html).toContain("vencimento=mes&amp;situacao=received");
    expect(html).toContain("situacao=received&amp;origem=Card%C3%A1pio");
    expect(html).not.toContain("Pedidos do cardápio");
    expect(html).not.toContain("Importar do Asaas");
  });

  it("preserva a navegação de leitura e oculta opções sem permissão", () => {
    const html = renderToStaticMarkup(createElement(RecurringDashboard, { canWrite: false }));
    expect(html).toContain("Visão geral");
    expect(html).toContain("aba=assinaturas");
    expect(html).toContain("aba=cobrancas");
    expect(html).not.toMatch(/Nova cobrança|notas-fiscais|aba=lembretes|aba=vinculos/);
    const write = renderToStaticMarkup(
      createElement(RecurringDashboard, {
        fiscal: true,
        reminders: true,
        canWrite: true,
      }),
    );
    expect(write).toContain("Nova cobrança");
    expect(write).toContain("aba=lembretes");
    expect(write).toContain("notas-fiscais");
  });
});
