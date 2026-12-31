import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InvoiceHistory } from "@/app/(app)/notas-fiscais/invoice-history";
import { InvoiceDetails, NewInvoice } from "@/app/(app)/notas-fiscais/invoice-forms";
import { FiscalSetup } from "@/app/(app)/notas-fiscais/fiscal-setup";

const { sql, received } = vi.hoisted(() => ({ sql: vi.fn(), received: vi.fn() }));
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/app/(app)/notas-fiscais/actions", () => ({ manage: vi.fn() }));
vi.mock("@/app/(app)/notas-fiscais/invoice-share-target", () => ({ invoiceConversation: vi.fn() }));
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
  it("prepara somente a baixa selecionada do Inter e mantém a competência editável", async () => {
    const data = { ...scope, local: false, inter: id, config: { ...config, provider: "nacional" as const } };
    const charge = { id: "inter:" + id, provider: "nacional", interReference: "INT001", amount: 10500, name: "Teste", description: "Suporte" };
    received.mockResolvedValueOnce([charge]);
    const html = renderToStaticMarkup(await NewInvoice(data));
    expect(received).toHaveBeenCalledWith(scope.org, scope.env, charge.id);
    expect(html).toContain("Banco Inter · Cobrança paga");
    expect(html).toContain("INT001");
    expect(html).toContain("105,00");
    expect(html).toContain("Suporte");
    expect(html).toContain("Data de competência");
    expect(html).toContain("Criar para revisão");
    expect(html).not.toMatch(/Solicitar emissão|name="amount"|name="contact"/);
    received.mockResolvedValueOnce([]);
    expect(renderToStaticMarkup(await NewInvoice(data))).toContain("Cobrança indisponível");
    received.mockResolvedValueOnce([charge]);
    expect(renderToStaticMarkup(await NewInvoice({ ...data, config }))).toContain("requer o Emissor Nacional");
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

const national = {
  ...config, provider: "nacional" as const, code: "010101",
  national: { cnpj: "11222333000181", municipality: "3550308", regime: "simples" as const, series: "00009", totalRate: 5.5 },
  sandbox: false, production: false,
};
const certificate = { cnpj: national.national.cnpj, expiresAt: "2027-04-30T23:59:59Z", days: 90, tested: true };
const nationalInvoice = {
  ...invoice, config: national, provider: "nacional", dps_id: "DPS12345",
  remote_id: "1".repeat(50), state: "issued", number: "250", competence: "01/01/2027",
};

describe("NFS-e Nacional · orientação e segurança da tela", () => {
  function setup(owner: boolean, local: boolean, active?: typeof certificate) {
    return renderToStaticMarkup(createElement(FiscalSetup, {
      owner, local, preparing: false, fields: ["iss"],
      config: { ...national, certificate: active ?? null },
    }));
  }

  it("restringe o arquivo ao proprietário e dispensa credenciais no simulador", () => {
    const plain = setup(true, false);
    expect(plain).toContain('name="certificate"');
    expect(plain).toContain('accept=".pfx,.p12"');
    expect(plain).toContain('name="password"');
    expect(plain).toContain('name="municipality"');
    expect(plain).toContain("São Paulo - SP");
    expect(plain).toContain('name="totalRate"');
    expect(plain).toContain("Supervisionado");
    expect(plain).not.toContain('value="production"');
    const demo = setup(true, true, certificate);
    expect(demo).not.toMatch(/type="password"|type="file"|value="production"|removeCertificate/);
    const admin = setup(false, false, certificate);
    expect(admin).toContain("Somente o proprietário");
    expect(admin).not.toMatch(/<form|11222333000181|removeCertificate/);
  });
  it("permite voltar à cobrança somente enquanto o módulo do Inter estiver ativo", async () => {
    const detail = { ...nationalInvoice, payment_ref: "inter:" + id };
    sql.mockResolvedValueOnce([{ ...detail, inter_enabled: true }]).mockResolvedValueOnce([detail]);
    const render = async () => renderToStaticMarkup(await InvoiceDetails({ ...scope, id, local: false }));
    expect(await render()).toContain("/banco-inter?cobranca=" + id);
    expect(await render()).not.toContain("/banco-inter");
  });

  it("libera a produção apenas com A1 válido e homologado e confirma a remoção", () => {
    const untested = setup(true, false, { ...certificate, tested: false });
    expect(untested).toContain("Homologação necessária");
    expect(untested).not.toContain('value="production"');
    const expired = setup(true, false, { ...certificate, days: 0 });
    expect(expired).toContain("Certificado vencido");
    expect(expired).toContain('name="certificate"');
    expect(expired).not.toContain('value="production"');
    const tested = setup(true, false, certificate);
    expect(tested).toContain("Homologação concluída");
    expect(tested).toContain('value="production"');
    expect(tested).toContain('value="removeCertificate"');
    expect(tested).toMatch(/<input type="checkbox"[^>]*required[^>]*name="confirm"/);
    expect(tested).not.toContain('name="password"');
  });

  it("solicita a competência da nota avulsa e da cobrança", async () => {
    sql.mockResolvedValueOnce([{ id: "cliente-1", name: invoice.name }]);
    const charge = { id: "c1", amount: 19500, name: invoice.name, due: "2026-12-02" };
    received.mockResolvedValueOnce([
      charge,
      { ...charge, id: "c2", provider: "asaas", name: "Contrato com Asaas" },
      { ...charge, id: "c3", provider: "nacional", serviceCode: "020101", name: "Serviço incompatível" },
    ]);
    const html = renderToStaticMarkup(await NewInvoice({ ...scope, config: national, local: false }));
    expect(html.match(/name="competence"/g)).toHaveLength(2);
    expect(html).toContain("Emissor Nacional");
    expect(html).toContain("sem valor fiscal");
    expect(html).not.toMatch(/Contrato com Asaas|Serviço incompatível/);
  });

  it("exporta todas as páginas com filtros e mantém o ambiente histórico somente para consulta", async () => {
    sql.mockResolvedValueOnce([{ total: 31, issued: 30, issued_value: "980000" }])
      .mockResolvedValueOnce([{ ...nationalInvoice, matching: 30 }])
      .mockResolvedValueOnce([nationalInvoice]);
    const history = renderToStaticMarkup(await InvoiceHistory({
      ...scope, archived: true, q: "Loja Verde", status: "issued", page: 2,
    }));
    expect(history).toContain("9.800,00");
    expect(history).toContain('/notas-fiscais/exportar?environment=sandbox&amp;q=Loja+Verde&amp;status=issued"');
    expect(history).toContain("nota=" + id + "&amp;environment=sandbox");
    const detail = renderToStaticMarkup(await InvoiceDetails({ ...scope, id, local: false, archived: true }));
    expect(detail).toContain("Resumo em PDF");
    expect(detail).not.toMatch(/<form|Preparar substituição|Consultar situação|Cancelar nota fiscal/);
  });

  it("exibe a trilha de ações e bloqueia operações sem certificado válido", async () => {
    sql.mockResolvedValueOnce([{
      ...nationalInvoice, contact_id: "cliente_1",
      timeline: [{ id: "1", action: "issue", dated: "01/01/2027 08:30", state: "issued" }],
    }]);
    const html = renderToStaticMarkup(await InvoiceDetails({ ...scope, id, local: false, blocked: true, contacts: true }));
    expect(html).toContain("Histórico da nota");
    expect(html).toContain("Emissão · Autorizada");
    expect(html).toContain("/contacts?contato=cliente_1");
    expect(html).not.toMatch(/Preparar substituição|Consultar situação|Cancelar nota fiscal/);
  });

  it("separa documentos internos da consulta oficial e evita a substituição em cascata", async () => {
    sql.mockResolvedValueOnce([nationalInvoice])
      .mockResolvedValueOnce([{ ...nationalInvoice, replaces_id: "original" }])
      .mockResolvedValueOnce([{ ...nationalInvoice, replacement_id: "substituta", replacement_state: "review" }]);
    const html = renderToStaticMarkup(await InvoiceDetails({ ...scope, id, local: false }));
    expect(html).toContain("Resumo em PDF");
    expect(html).toContain("/notas-fiscais/documento?id=" + id + "&amp;format=xml");
    expect(html).toContain("Preparar substituição");
    expect(html).not.toContain("ConsultaPublica");
    const live = renderToStaticMarkup(await InvoiceDetails({ ...scope, env: "production", id, local: false }));
    expect(live).toContain("ConsultaPublica/?tpc=1&amp;chave=" + nationalInvoice.remote_id);
    expect(live).toContain("Copiar link de consulta");
    expect(live).toContain("Ver nota original");
    expect(live).not.toContain("Preparar substituição");
    const pending = renderToStaticMarkup(await InvoiceDetails({ ...scope, id, local: false }));
    expect(pending).toContain("Ver substituição");
    expect(pending).not.toMatch(/Cancelar nota fiscal|Preparar substituição/);
  });

  it("permite consultar uma DPS sem resposta, sem reenviar nem descartar", async () => {
    sql.mockResolvedValueOnce([{ ...nationalInvoice, remote_id: null, state: "unknown", replaces_id: "original" }]);
    const html = renderToStaticMarkup(await InvoiceDetails({ ...scope, id, local: false }));
    expect(html).toContain("Consultar situação");
    expect(html).not.toMatch(/Descartar substituição|Solicitar emissão|Reabrir com a configuração atual/);
  });

  it("oferece o rascunho no WhatsApp somente na produção ativa para contatos individuais e perfis com escrita", async () => {
    const row = { ...nationalInvoice, whatsapp: true, contact_id: "cliente-1" };
    const args = { ...scope, id, local: false, env: "production" as const, inbox: true };
    sql.mockResolvedValueOnce([row]).mockResolvedValueOnce([row])
      .mockResolvedValueOnce([{ ...row, whatsapp: false }]).mockResolvedValueOnce([row]);
    expect(renderToStaticMarkup(await InvoiceDetails(args))).toContain("Preparar no WhatsApp");
    expect(renderToStaticMarkup(await InvoiceDetails({ ...args, inbox: false }))).not.toContain("Preparar no WhatsApp");
    expect(renderToStaticMarkup(await InvoiceDetails(args))).not.toContain("Preparar no WhatsApp");
    expect(renderToStaticMarkup(await InvoiceDetails({ ...args, archived: true }))).not.toContain("Preparar no WhatsApp");
  });

  it("permite rever rejeições e descartar apenas rascunhos de substituição", async () => {
    sql.mockResolvedValueOnce([{ ...nationalInvoice, remote_id: null, state: "error", replaces_id: "original" }]);
    const html = renderToStaticMarkup(await InvoiceDetails({ ...scope, id, local: false }));
    expect(html).toContain("Reabrir com a configuração atual");
    expect(html).toContain("Descartar substituição");
    expect(html).not.toContain("Consultar situação");
  });
});
