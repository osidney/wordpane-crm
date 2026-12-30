import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/asaas/recorrencias/route";

const mocks = vi.hoisted(() => ({
  session: vi.fn(), sql: vi.fn(), target: vi.fn(), profile: vi.fn(),
  contact: vi.fn(), conversation: vi.fn(), invoices: vi.fn(),
  resend: vi.fn(), check: vi.fn(), end: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requireSession: mocks.session }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_BASE_URL: "https://crm.example" }) }));
vi.mock("@/lib/db", async original => ({
  ...await original<typeof import("@/lib/db")>(), getSql: () => mocks.sql,
}));
vi.mock("@/server/asaas/access", async original => ({
  ...await original<typeof import("@/server/asaas/access")>(),
  connection: async () => ({ environment: "sandbox" }),
  credentials: async () => ({ environment: "sandbox", key: "test" }),
}));
vi.mock("@/server/access/scope", () => ({
  canReadContact: mocks.contact, canReadConversation: mocks.conversation,
}));
vi.mock("@/server/asaas/charges", () => ({ target: mocks.target }));
vi.mock("@/server/asaas/profile", () => ({ readProfile: mocks.profile }));
vi.mock("@/server/asaas/subscriptions", async original => ({
  ...await original<typeof import("@/server/asaas/subscriptions")>(),
  invoices: mocks.invoices, manualInvoice: mocks.resend, endSubscription: mocks.end,
  checkPending: mocks.check,
}));

const session = {
  role: "admin", organizationId: "org", userId: "u",
  access: { memberId: "m", confidential: true, policy: {
    scope: "all", triage: true, modules: { finance: "operate" }, actions: ["cancelBilling"],
  } },
};
const url = "https://crm.example/api/asaas/recorrencias";
const post = (data: object) => POST(new Request(url, {
  method: "POST", headers: { origin: "https://crm.example", "Content-Type": "application/json" },
  body: JSON.stringify({ environment: "sandbox", ...data }),
}));
const create = {
  lead: "deal", notify: true, amountCents: 9000, billingType: "PIX",
  dueDate: "2030-01-01", description: "Plano", cycle: "MONTHLY",
};
const cases = [
  { action: "faturas", run: () => GET(new Request(url + "?environment=sandbox&id=sub_1")), operation: mocks.invoices },
  { action: "reenviar", run: () => post({ action: "reenviar", id: "sub_1", payment: "pay_1" }), operation: mocks.resend },
  { action: "consultar", run: () => post({ action: "consultar", id: crypto.randomUUID() }), operation: mocks.check },
  { action: "encerrar", run: () => post({ action: "encerrar", id: "sub_1" }), operation: mocks.end },
];

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("ASAAS", "on");
  mocks.session.mockResolvedValue(session);
  mocks.sql.mockReturnValue([{ allowed: false }]);
  mocks.target.mockResolvedValue({ contactId: "person", conversationId: "chat" });
  mocks.profile.mockResolvedValue({ cpfCnpj: "11111111111" });
  mocks.contact.mockResolvedValue(true);
  mocks.conversation.mockResolvedValue(true);
});
afterEach(() => { vi.unstubAllEnvs(); });

it.each(cases)("valida o escopo antes de $action e preserva o acesso autorizado", async ({ run, operation }) => {
  operation.mockResolvedValue({ ok: true });
  expect((await run()).status).toBe(404);
  expect(operation).not.toHaveBeenCalled();
  mocks.sql.mockReturnValue([{ allowed: true }]);
  expect((await run()).status).toBe(200);
  expect(operation).toHaveBeenCalledOnce();
  mocks.session.mockResolvedValue({ ...session, role: "owner" });
  mocks.sql.mockClear();
  expect((await run()).status).toBe(200);
  expect(mocks.sql).not.toHaveBeenCalled();
});

it("não consulta o perfil de cobrança de uma negociação ou conversa sem acesso", async () => {
  mocks.contact.mockResolvedValueOnce(false);
  expect((await post(create)).status).toBe(404);
  expect(mocks.contact).toHaveBeenCalledWith(session, "person");
  mocks.conversation.mockResolvedValueOnce(false);
  expect((await post(create)).status).toBe(404);
  expect(mocks.conversation).toHaveBeenCalledWith(session, "chat");
  expect(mocks.profile).not.toHaveBeenCalled();
});

it("não revela uma assinatura com destinatário restrito ao repetir a oferta", async () => {
  const previous = { id: "local", provider_id: "sub_existing" };
  mocks.sql.mockReturnValue([{ ...previous, allowed: false }]);
  expect((await post(create)).status).toBe(404);
  mocks.sql.mockReturnValue([{ ...previous, allowed: true }]);
  expect(await (await post(create)).json()).toEqual({ id: "sub_existing" });
});
