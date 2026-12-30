import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InvoiceHistory } from "@/app/(app)/notas-fiscais/invoice-history";
import { InvoiceDetails, NewInvoice } from "@/app/(app)/notas-fiscais/invoice-forms";
import { FiscalSetup } from "@/app/(app)/notas-fiscais/fiscal-setup";

const { sql, received } = vi.hoisted(() => ({ sql: vi.fn(), received: vi.fn() }));
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/app/(app)/notas-fiscais/actions", () => ({ manage: vi.fn() }));
vi.mock("@/server/fiscal/service", () => ({
  labels: { review: "Aguardando revisão", issued: "Autorizada", unknown: "Conferir no emissor" },
  receivedCharges: received,
}));
vi.mock("@/server/fiscal/provider", () => ({ safeDocument: () => null }));

const id = "6dc6aeb5-9706-45a5-b862-252df1009c49";
const scope = { org: "empresa-de-teste", env: "sandbox" as const };
const config = {
  provider: "asaas" as const, environment: scope.env, code: "123",
  service: "Consultoria", taxes: {}, useId: false, automatic: false,
};
const invoice = {
  id, state: "review", title: "Consultoria", name: "Loja Verde", amount: 19500,
  provider: "asaas", dated: "02/12/2026", payment_ref: "pay_demo", config,
};

afterEach(() => vi.resetAllMocks());

describe("Financeiro · notas de serviço", () => {
  it("mostra o histórico primeiro e preserva a busca e a paginação no caminho até a nota", async () => {
    sql.mockResolvedValueOnce([{ total: 41, review: 40, issued: 1, errors: 0 }])
      .mockResolvedValueOnce([{ ...invoice, matching: 40 }]);
    const html = renderToStaticMarkup(await InvoiceHistory({
      ...scope, provider: "asaas", q: "Loja Verde", status: "review", page: 2,
    }));
    expect(html).toContain("Notas de serviço");
    expect(html).toContain("Rascunho");
    expect(html).toContain("q=Loja+Verde&amp;status=review&amp;p=2&amp;nota=" + id);
    expect(html).not.toContain("pay_demo");
    expect(html).not.toContain("Salvar configuração");
    expect(received).not.toHaveBeenCalled();
    for (const args of sql.mock.calls) {
      expect(args).toContain(scope.org);
      expect(args).toContain(scope.env);
    }
  });

  it("orienta o primeiro cadastro sem mostrar os campos fiscais na listagem", async () => {
    sql.mockResolvedValueOnce([{ total: 0 }]).mockResolvedValueOnce([]);
    const html = renderToStaticMarkup(await InvoiceHistory({
      ...scope, q: "", status: "", page: 1,
    }));
    expect(html).toContain("Configurar emissor");
    expect(html).toContain("/notas-fiscais?acao=configurar");
    expect(html).not.toContain("Tributos do Asaas");
  });

  it("mostra a configuração no fluxo de primeira nota e mantém o simulador isolado", () => {
    const html = renderToStaticMarkup(createElement(FiscalSetup, {
      config: null, local: true, preparing: true, fields: ["iss"],
    }));
    expect(html).toContain("Salvar e continuar");
    expect(html).not.toContain("production");
    expect(html).not.toContain("password");
  });

  it("separa a criação avulsa de uma cobrança recebida, sem emitir automaticamente", async () => {
    sql.mockResolvedValueOnce([{ id: "cliente-1", name: invoice.name }]);
    received.mockResolvedValueOnce([{ id: "c1", amount: 19500, name: invoice.name, due: "2026-12-02" }]);
    const html = renderToStaticMarkup(await NewInvoice({ ...scope, config, local: true }));
    expect(received).toHaveBeenCalledWith(scope.org, scope.env);
    expect(html).toContain("Criar para revisão");
    expect(html).toContain("Vincular cobrança");
    expect(html).not.toContain("Solicitar emissão");
  });

  it("restringe o detalhe à organização e ambiente, sem emissão real no simulador", async () => {
    sql.mockResolvedValueOnce([invoice]);
    const html = renderToStaticMarkup(await InvoiceDetails({ ...scope, id, local: true }));
    expect(sql).toHaveBeenCalledWith(expect.any(Array), scope.org, scope.env, id);
    expect(html).toContain("Conferir dados locais");
    expect(html).toContain("Aplicar configuração atual");
    expect(html).not.toContain("Solicitar emissão");
  });

  it("exige confirmação e justificativa antes de cancelar uma nota emitida", async () => {
    sql.mockResolvedValueOnce([{ ...invoice, state: "issued", remote_id: "ref", number: "42" }]);
    const html = renderToStaticMarkup(await InvoiceDetails({ ...scope, id, local: false }));
    expect(html).toContain("NFS-e 42");
    expect(html).toContain("Justificativa de cancelamento");
    expect(html).toContain("Confirmo a solicitação de cancelamento");
    expect(html).toContain("Consultar situação");
    expect(html).not.toContain("Solicitar emissão");
  });
});
