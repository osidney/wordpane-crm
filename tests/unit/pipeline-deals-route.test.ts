import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as billingGet, POST as billingPost } from "@/app/api/asaas/conversations/[id]/route";
import { POST } from "@/app/api/pipeline/leads/route";

const state = vi.hoisted(() => ({
  queue: [] as unknown[][], inserts: [] as unknown[], history: vi.fn(), publish: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({
  requireSession: async () => ({ role: "owner", organizationId: "org", userId: "user" }),
}));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_BASE_URL: process.env.APP_BASE_URL ?? "http://localhost:3000" }) }));
vi.mock("@/server/branding", () => ({ getBranding: async () => ({ currency: "BRL" }) }));
vi.mock("@/server/events/bus", () => ({ publish: state.publish }));
vi.mock("@/server/leads/stage-history", () => ({ recordLeadCreated: state.history }));
vi.mock("@/lib/db", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/db")>();
  const db: Record<string, unknown> = {};
  for (const method of ["select", "from", "innerJoin", "orderBy", "where", "for", "limit", "insert", "onConflictDoNothing", "returning"]) {
    db[method] = () => db;
  }
  db.transaction = (work: (tx: unknown) => Promise<unknown>) => work(db);
  db.values = (fields: unknown) => { state.inserts.push(fields); return db; };
  db.then = (resolve: (v: unknown) => void) => resolve(state.queue.shift() ?? []);
  return { ...actual, getDb: () => db };
});

const origin = process.env.APP_BASE_URL || "http://localhost:3000";
const data = { contactId: "person", stageId: "stage", funnelId: "funnel", dealTitle: "Hospedagem",
  serviceName: "Hospedagem", dealCycle: "monthly", dealOwnerId: "member", amountCents: 1500, dealRequestId: randomUUID() };
const post = () => POST(new Request(origin + "/api/pipeline/leads", {
  method: "POST", headers: { "content-type": "application/json", origin: new URL(origin).origin },
  body: JSON.stringify(data),
}));
const person = [{ id: "person" }], stage = [{ id: "stage" }], member = [{ id: "member" }];
describe("Criação de uma negociação no funil", () => {
  beforeEach(() => {
    state.inserts = [];
    state.queue = [];
    vi.clearAllMocks();
  });

  it.each([true, false])("preserva a oportunidade existente e grava um histórico (principal %s)", async isPrimary => {
    state.queue.push(person, [], stage, member, isPrimary ? [] : [{ id: "old" }], [{ position: 4 }], [{ id: "new" }]);
    const response = await post();
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: "new" });
    expect(state.inserts).toHaveLength(1);
    expect(state.inserts[0]).toMatchObject({ isPrimary, organizationId: "org", contactId: "person",
      dealTitle: "Hospedagem", dealCycle: "monthly", amountCents: 1500, currency: "BRL", position: 5 });
    expect(state.history).toHaveBeenCalledWith(expect.objectContaining({
      leadId: "new", actorUserId: "user", contactId: "person", organizationId: "org", stageId: "stage",
    }), expect.anything());
    expect(state.publish).toHaveBeenCalledTimes(1);
  });

  it("reutiliza o identificador no reenvio e não duplica o evento", async () => {
    state.queue.push(person, [{ id: "existing", contactId: "person" }]);
    expect(await (await post()).json()).toEqual({ id: "existing" });
    expect(state.inserts).toHaveLength(0);
    expect(state.history).not.toHaveBeenCalled();
    expect(state.publish).not.toHaveBeenCalled();
  });

  it("rejeita contato, etapa ou responsável indisponível sem inserir dados", async () => {
    state.queue.push([], person, [], [], person, [], stage, []);
    expect((await post()).status).toBe(404);
    expect((await post()).status).toBe(422);
    expect((await post()).status).toBe(422);
    expect(state.inserts).toHaveLength(0);
    expect(state.history).not.toHaveBeenCalled();
  });
});


describe("Cobranças da conversa por negociação", () => {
  const deals = [
    { id: "a", title: "Site", cycle: "once", removed: null },
    { id: "b", title: "Mensalidade", cycle: "monthly", removed: null },
  ];
  const ctx = { params: Promise.resolve({ id: "conversation" }) };
  const path = origin + "/api/asaas/conversations/conversation";
  const get = (query = "") => billingGet(new Request(path + query), ctx);

  beforeEach(() => {
    state.queue = [[{ contactId: "person" }]];
    vi.stubEnv("ASAAS", "on");
  });

  afterEach(() => { vi.unstubAllEnvs(); });

  it("pede a identificação do negócio quando a conversa tem vários", async () => {
    state.queue.push(deals);
    expect(await (await get()).json()).toMatchObject({ leadId: null, canCreate: false,
      choices: [{ id: "a", cycle: "once" }, { id: "b", cycle: "monthly" }] });
  });

  it("mantém a seleção explícita e rejeita um negócio de outro contato", async () => {
    state.queue.push(deals, [{ contactId: "person" }], deals);
    expect(await (await get("?leadId=b")).json()).toMatchObject({ leadId: "b" });
    expect((await get("?leadId=c")).status).toBe(404);
  });

  it("impede criação ambígua de cobrança quando um segundo negócio aparece", async () => {
    state.queue.push(person, deals);
    const response = await billingPost(new Request(path, { method: "POST", headers: { origin: new URL(origin).origin } }), ctx);
    expect(response.status).toBe(409);
  });

  it("preserva o fluxo de um único cartão", async () => {
    state.queue.push([deals[0]]);
    expect(await (await get()).json()).toMatchObject({ leadId: "a" });
  });
});
