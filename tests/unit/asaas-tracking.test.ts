import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dashboard, invoices } from "@/server/asaas/subscriptions";
import { financeLedger } from "@/server/asaas/finance";
import { asaasWebhook } from "@/server/asaas/webhook";

const mocks = vi.hoisted(() => ({ sql: vi.fn(), transport: vi.fn() }));
vi.mock("@/lib/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/db")>()),
  getSql: () => Object.assign(mocks.sql, {
    begin: (run: (sql: typeof mocks.sql) => Promise<void>) => run(mocks.sql),
  }),
}));
vi.mock("@/server/asaas/access", () => ({
  asaasEnabled: () => true,
  connection: async () => ({ environment: "sandbox", apiKey: "fake", webhookToken: "hook" }),
  credentials: async () => ({ environment: "sandbox", key: "fake" }),
}));
vi.mock("@/lib/crypto", () => ({ decryptSecret: (value: string) => value }));

const session = { userId: "demo", role: "owner", organizationId: "company" };
const tracked = {
  id: "sub_imported", imported: true, customerId: "cus_1",
  title: "Plano", contactId: "crm-contact", contactName: "Contato escolhido",
};
const remote = {
  id: tracked.id, customer: tracked.customerId, value: 99.90, cycle: "MONTHLY",
  status: "ACTIVE", description: "Plano atual", externalReference: "local-record",
};
const payment = {
  id: "pay_1", customer: remote.customer, subscription: remote.id, value: remote.value,
  dueDate: "2026-05-01", status: "RECEIVED",
};
const local = {
  id: "local-record", provider_id: "sub_local", client_name: "Outra pessoa", lead_id: "other-lead",
};
function setup(rows: object[], issued: object[] = []) {
  mocks.sql.mockImplementation((parts: TemplateStringsArray) => {
    const query = parts.join("?");
    if (query.includes("from finance_selection f")) return rows;
    if (query.includes("from recurring_billing")) return issued;
    if (query.includes("select customer_id from finance_selection")) return [{customer_id: remote.customer}];
    return [];
  });
}
const hook = (event: string, id = remote.id) => asaasWebhook(
  new Request("https://test.invalid/hook", {
    method: "POST",
    headers: { "asaas-access-token": "hook" },
    body: JSON.stringify({ event, id: "evt_1", subscription: { id, description: "Antigo" } }),
  }), "company", "sandbox",
);

beforeEach(() => {
  mocks.sql.mockReset();
  mocks.transport.mockReset();
  vi.stubGlobal("fetch", mocks.transport);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("Assinaturas do Asaas acompanhadas no Financeiro", () => {
  it("não atribui uma negociação pela referência externa e isola falhas parciais", async () => {
    setup([tracked, { ...tracked, id: "sub_missing" }, { ...tracked, id: "sub_changed" }], [local]);
    mocks.transport.mockImplementation((url: string) => {
      const id = url.split("/").pop();
      if (id === "sub_missing") return new Response(null, { status: 404 });
      return Response.json({
        ...remote, id, deleted: id === local.provider_id,
        customer: id === "sub_changed" ? "cus_other" : remote.customer,
      });
    });
    const data = await dashboard(session);
    expect(data.metrics).toMatchObject({ active: 1, customers: 1, mrr: 9990 });
    expect(data.failures.sort()).toEqual(["sub_changed", "sub_missing"]);
    expect(data.rows).toMatchObject([
      { id: "sub_local", lead: local.lead_id, name: local.client_name, imported: false, deleted: true },
      { id: remote.id, contactId: tracked.contactId, name: tracked.contactName, lead: null, imported: true, externalReference: null },
    ]);
    expect(mocks.transport).toHaveBeenCalledTimes(4);
  });

  it("completa os nomes de todos os pagadores, consultando uma vez por pagador", async () => {
    const records = Array.from({ length: 19 }, (_, i) => ({
      ...tracked, id: "sub_" + i, customerId: "cus_" + (i % 8), contactId: null, contactName: null,
    }));
    setup(records);
    mocks.transport.mockImplementation((url: string) => {
      const id = url.split("/").pop()!;
      if (id.startsWith("cus_")) return Response.json({ id, name: "Empresa " + id });
      return Response.json({ ...remote, id, customer: records.find((r) => r.id === id)?.customerId });
    });
    const data = await dashboard(session);
    expect(data.rows).toHaveLength(19);
    expect(data.rows.every((r) => r.name === "Empresa " + r.customer)).toBe(true);
    expect(mocks.transport).toHaveBeenCalledTimes(27);
    expect(mocks.transport.mock.calls.every(([, opts]) => opts.method === "GET")).toBe(true);
  });

  it("concilia a mesma fatura uma vez, inclusive no extrato, sem expor o vínculo interno", async () => {
    setup([tracked, { ...tracked, id: payment.id, contactName: null, contactId: null }]);
    mocks.transport.mockImplementation((url: string) => Response.json(
      url.endsWith(payment.id) ? payment : { data: [payment], hasMore: false },
    ));
    const ledger = await financeLedger(session);
    expect(ledger.failures).toEqual([]);
    expect(ledger.rows).toHaveLength(1);
    expect(ledger.rows[0]).toMatchObject({
      name: tracked.contactName, cents: 9990, origin: "Asaas", kind: "Recorrente",
      state: "received", lead: null, subscription: tracked.id,
    });
    expect(ledger.choices[0]).toEqual({id: tracked.id, title: tracked.title});
  });

  it("não anexa uma cobrança de outro pagador à assinatura importada", async () => {
    setup([tracked]);
    mocks.transport.mockImplementation(() => Response.json({ data: [{ ...payment, customer: "cus_other" }], hasMore: false }));
    expect(await financeLedger(session)).toMatchObject({ failures: [tracked.id], rows: [] });
    await expect(invoices("company", "sandbox", tracked.id, 0)).rejects.toThrow("divergente");
  });

  it("interrompe novas consultas em caso de limite, mantendo os dados já verificados", async () => {
    setup(Array.from({ length: 19 }, (_, i) => ({ ...tracked, id: "sub_" + i })));
    mocks.transport.mockImplementation((url: string) => {
      const id = url.split("/").pop();
      if (id === "sub_1") return new Response(null, { status: 429 });
      return Response.json({ ...remote, id });
    });
    const page = await dashboard(session);
    expect(mocks.transport).toHaveBeenCalledTimes(5);
    expect(page.failures).toHaveLength(15);
    expect(page.metrics.active).toBe(4);
  });

  it("interrompe a paginação se o provedor repetir a mesma página de faturas", async () => {
    setup([tracked]);
    const repeated = () => Response.json({ data: [payment], hasMore: true });
    mocks.transport.mockImplementationOnce(repeated).mockImplementationOnce(repeated);
    expect(await financeLedger(session)).toMatchObject({ failures: [tracked.id], rows: [] });
    expect(mocks.transport).toHaveBeenCalledTimes(2);
  });

  it("confere o título no Asaas em vez de aplicar um webhook atrasado", async () => {
    setup([tracked]);
    mocks.transport.mockResolvedValueOnce(Response.json(remote));
    expect((await hook("SUBSCRIPTION_UPDATED")).status).toBe(200);
    const update = mocks.sql.mock.calls.find(([parts]) => parts.join("").includes("update finance_selection"));
    expect(update?.slice(1)).toEqual(["Plano atual", "company", "sandbox", tracked.id, "Plano atual"]);
  });

  it("ignora assinaturas externas não selecionadas e mantém o histórico em caso de exclusão", async () => {
    mocks.sql.mockReturnValue([]);
    expect((await hook("SUBSCRIPTION_CREATED", "sub_another")).status).toBe(200);
    expect(mocks.transport).not.toHaveBeenCalled();
    setup([tracked]);
    mocks.transport.mockResolvedValueOnce(new Response(null, {status: 404}));
    expect((await hook("SUBSCRIPTION_DELETED")).status).toBe(200);
    expect(mocks.sql.mock.calls.every(([parts]) => !/update finance_selection|delete from/.test(parts.join("")))).toBe(true);
  });
});
