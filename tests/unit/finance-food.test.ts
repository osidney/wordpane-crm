import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "@/app/api/asaas/financeiro/route";
import { financeLedger } from "@/server/asaas/finance";

const mocks = vi.hoisted(() => ({
  sql: vi.fn(), session: vi.fn(), selection: vi.fn(), transport: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requireSession: mocks.session }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_BASE_URL: "https://crm.example" }) }));
vi.mock("@/lib/db", async original => ({
  ...await original<typeof import("@/lib/db")>(), getSql: () => mocks.sql,
}));
vi.mock("@/server/asaas/subscriptions", async original => ({
  ...await original<typeof import("@/server/asaas/subscriptions")>(),
  activeAccess: async () => ({ environment: "sandbox", key: "fake" }),
}));
vi.mock("@/server/asaas/finance-selection", () => ({
  financeSelections: mocks.selection, payerNames: async () => new Map(),
}));

const session = { organizationId: "org", userId: "a", role: "owner" };
const order = {
  provider: "pay_cart", id: crypto.randomUUID(), shop: crypto.randomUUID(),
  store: "Bistrô", number: "932", total: 1500, method: "pix", buyer: "Maria",
  status: "CONFIRMED", credit: "2025-07-10", due: "2025-07-09",
  url: "https://sandbox.asaas.com/i/test",
};
const payment = {
  id: order.provider, value: 15, billingType: "PIX", dueDate: order.due, customer: "cus_1",
  status: "RECEIVED", creditDate: order.credit, description: "Loja",
};
const tracked = { id: order.provider, customerId: payment.customer, contactName: "Maria", title: "Pedido" };
const post = (params: object) => POST(new Request("https://crm.example/api/asaas/financeiro", {
  method: "POST",
  headers: { origin: "https://crm.example", "Content-Type": "application/json" },
  body: JSON.stringify({ id: order.provider, environment: "sandbox", ...params }),
}));

function setup(orders: object[], charges: object[] = []) {
  mocks.sql.mockImplementation((parts: TemplateStringsArray, ...values: unknown[]) => {
    const sql = parts.join("?");
    if (sql.includes("from food_order")) {
      expect(values).toEqual([session.organizationId, "sandbox"]);
      expect(sql).toContain("m.module='food'");
      expect(sql).toContain("s.organization_id=o.organization_id");
      expect(sql).toContain("o.pay_method in ('pix','card')");
      return orders;
    }
    if (sql.includes("from asaas_charge")) return charges;
    if (sql.includes("from recurring_billing")) return [];
    throw Error("Consulta inesperada no Financeiro");
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ASAAS","on");
  vi.stubEnv("WORDPANE_LOCAL_SIMULATOR","0");
  vi.stubGlobal("fetch", mocks.transport);
  mocks.session.mockResolvedValue(session);
  mocks.selection.mockResolvedValue([]);
  setup([order]);
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("abre o pedido exato, sem confundir cartão a compensar com o recebimento do Pix", async () => {
  setup([{ ...order, method: "card" }, { ...order, provider: "pay_pix", status: "RECEIVED" }]);
  const { rows } = await financeLedger(session);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({
    origin: "Cardápio", kind: "Avulsa", method: "Cartão de crédito", name: "Maria",
    state: "confirmed", cents: 1500, due: order.due, orderLabel: "Pedido #932 · Bistrô",
    orderUrl: "/cardapios?loja=" + order.shop + "&guia=pedidos&pedido=" + order.id + "#pedido",
  });
  expect(rows[0]?.receivedOn).toBeUndefined();
  expect(rows[1]).toMatchObject({ state: "received", method: "Pix", receivedOn: order.credit });
  expect(mocks.transport).not.toHaveBeenCalled();
});

it("não adivinha vencimento ou crédito de registros antigos, cancelados ou futuros", async () => {
  setup([{ ...order, due: null }, { ...order, provider: "pay_legacy", status: null },
    { ...order, provider: "pay_future", status: "RECEIVED", credit: "2099-01-01" },
    { ...order, provider: "pay_deleted", status: "DELETED" }]);
  const { rows } = await financeLedger(session);
  expect(rows).toHaveLength(2);
  expect(rows[0]).toMatchObject({ state: "cancelled", invoice: null });
  expect(rows.every(r => !r.receivedOn)).toBe(true);
});

it("mantém uma única cobrança com o estado atual do vínculo manual", async () => {
  mocks.selection.mockResolvedValue([tracked]);
  mocks.transport.mockResolvedValue(Response.json(payment));
  const { rows } = await financeLedger(session);
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    origin: "Cardápio", state: "received", title: "Loja", receivedOn: order.credit,
    orderLabel: "Pedido #932 · Bistrô",
  });
  expect(mocks.transport).toHaveBeenCalledTimes(1);
});

it.each([{ value: 18 }, { subscription: "sub_1" }, { billingType: "CREDIT_CARD" }])(
  "não associa cobranças divergentes ao pedido (%o)", async fields => {
    mocks.selection.mockResolvedValue([tracked]);
    mocks.transport.mockResolvedValue(Response.json({ ...payment, ...fields }));
    const { rows } = await financeLedger(session);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.origin).toBe("Asaas");
    expect(rows[0]?.orderUrl).toBeUndefined();
  },
);

it("oculta pedidos e atalhos de propostas quando não há acesso", async () => {
  const charge = { provider_id: "pay_proposta", id: crypto.randomUUID(), proposal: true,
    proposals_enabled: true, amount_cents: 1400, due_date: order.due,
    billing_type: "BOLETO", payment_status: "RECEIVED", create_state: "ready" };
  setup([order], [charge]);
  const restricted = { ...session, role: "agent", access: { confidential: false, memberId: "a",
    policy: { scope: "all" as const, triage: true, modules: { finance: "read" as const }, actions: [] } } };
  const { rows } = await financeLedger(restricted);
  expect(rows).toHaveLength(1);
  expect(rows[0]?.proposalUrl).toBeUndefined();
  expect(mocks.sql.mock.calls.every(([q]) => !q.join("?").includes("from food_order"))).toBe(true);
  expect((await financeLedger(session)).rows.find(r => r.origin === "Proposta"))
    .toMatchObject({ proposalUrl: "/propostas?id=" + charge.id, method: "Boleto" });
});

it.each(["pay_cart","sub_service"])("a prévia de %s confirma título e valor sem criar vínculos", async id => {
  mocks.transport.mockResolvedValue(Response.json({ ...payment, id, cycle: "MONTHLY" }));
  const response = await post({ preview: true, id });
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ title: "Loja", cents: 1500 });
  expect(mocks.sql).not.toHaveBeenCalled();
  expect(mocks.transport).toHaveBeenCalledTimes(1);
  expect(mocks.transport.mock.calls[0]?.[1].method).toBe("GET");
});

it("rejeita prévia com remoção e exige permissão para operar o Financeiro", async () => {
  expect((await post({preview:true,remove:true})).status).toBe(422);
  expect((await post({})).status).toBe(422);
  mocks.session.mockResolvedValue({...session, role:"agent",access:{memberId:"a",confidential:false,
    policy:{scope:"all",triage:true,modules:{finance:"read"},actions:[]}}});
  expect((await post({preview:true})).status).toBe(403);
  expect(mocks.transport).not.toHaveBeenCalled();
  expect(mocks.sql).not.toHaveBeenCalled();
});

it.each([{ id: "pay_other" }, { deleted: true }])(
  "recusa prévia divergente ou excluída sem gravar (%o)", async fields => {
    mocks.transport.mockResolvedValue(Response.json({ ...payment, ...fields }));
    expect((await post({ preview: true })).status).toBe(409);
    expect(mocks.sql).not.toHaveBeenCalled();
  },
);

it("revalida a cobrança ao confirmar e desvincula só do painel", async () => {
  mocks.transport.mockResolvedValueOnce(Response.json(payment))
    .mockResolvedValueOnce(Response.json({ ...payment, deleted: true }))
    .mockResolvedValueOnce(Response.json(payment));
  expect((await post({ preview: true })).status).toBe(200);
  expect((await post({ remove: false })).status).toBe(409);
  expect(mocks.sql).not.toHaveBeenCalled();
  mocks.sql.mockResolvedValue([]);
  expect((await post({ remove: false })).status).toBe(200);
  expect((await post({ remove: true })).status).toBe(200);
  expect(mocks.sql.mock.calls[0]?.[0].join("?")).toContain("insert into finance_selection");
  expect(mocks.sql.mock.calls[1]?.[0].join("?")).toContain("delete from finance_selection");
  expect(mocks.transport).toHaveBeenCalledTimes(3);
  expect(mocks.transport.mock.calls.every(([, init]) => init.method === "GET")).toBe(true);
});

it("conserva o pagamento local e sinaliza a consulta parcial se o Asaas falhar", async () => {
  mocks.selection.mockResolvedValue([tracked]);
  mocks.transport.mockResolvedValue(new Response(null, { status: 503 }));
  const data = await financeLedger(session);
  expect(data.failures).toEqual([order.provider]);
  expect(data.rows).toMatchObject([{ id: order.provider, origin: "Cardápio", state: "confirmed" }]);
  expect(data.rows[0]?.receivedOn).toBeUndefined();
});
