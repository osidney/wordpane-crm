import { beforeEach, expect, it, vi } from "vitest";
import { review, type Decision } from "@/lib/agent-team";
import { deliver, generate, valid } from "@/server/ai/team-engine";

const stub = vi.hoisted(() => ({
  published: vi.fn(), context: vi.fn(), sql: vi.fn(), menu: vi.fn(), catalog: vi.fn(),
  cart: vi.fn(), model: vi.fn(), send: vi.fn(), voice: vi.fn(),
}));
vi.mock("@/server/ai/team-store", () => ({ published: stub.published, context: stub.context }));
vi.mock("@/lib/db", async original => ({ ...await original<typeof import("@/lib/db")>(), getSql: () => stub.sql }));
vi.mock("@/lib/ai", () => ({ chatJson: stub.model }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64") }) }));
vi.mock("@/server/food/cart", () => ({ botMenu: stub.menu, draftFoodCart: stub.cart }));
vi.mock("@/server/food/service", () => ({ foodCatalog: stub.catalog }));
vi.mock("@/server/events/bus", () => ({ publish: vi.fn() }));
vi.mock("@/server/inbox/send", () => ({ sendText: stub.send }));
vi.mock("@/server/ai/voice-reply", () => ({ replyWithConfiguredVoice: stub.voice }));

const store = { id: crypto.randomUUID(), name: "Forno", url: "https://crm.test/cardapio/forno", aiOrders: true };
const product = { name: "Margherita", id: crypto.randomUUID(), price: 4200, available: true,
  recipe: { sizes: [{ id: "g", name: "Grande", cents: 800 }], groups: [] } };
const customer = "Quero pedir 2 Margherita grande";
const thread = { id: "thread", turn: "turn", ficha: {} };
const agent = { name: "Pedro", id: "food", enabled: true, permissions: ["catalog", "voice"],
  policy: { businessModules: ["food"], split: true } };
const decision = { mode: "copilot", agent } as Decision;
let audit: unknown;
let state: string;

beforeEach(() => {
  vi.resetAllMocks();
  audit = undefined;
  state = "pending";
  stub.published.mockResolvedValue({ revision: 1, config: {
    enabled: true, agents: [agent], channels: { wa: "copilot" },
    rules: [{ enabled: true, agent: "food", from: 0, until: 23 }],
  } });
  stub.context.mockResolvedValue({ live: true, latest: "m1", stage: "", hour: 14, channel: "wa" });
  stub.menu.mockResolvedValue([store]);
  stub.catalog.mockResolvedValue({ menu: [product] });
  stub.cart.mockResolvedValue({ subtotal: 10000, url: store.url + "?carrinho=novo" });
  stub.send.mockResolvedValue({ messageId: "out1" });
  stub.sql.mockImplementation(async (parts: TemplateStringsArray, ...values: string[]) => {
    const query = parts.join("?");
    if (query.includes("select m.text as message")) return [{ message: customer }];
    if (query.includes("set audit_sources=")) audit = JSON.parse(values[0]!);
    if (query.includes("select * from agent_turn")) return [{ state, audit_sources: audit,
      conversation_id: "thread", message_id: "m1", agent: "food", revision: 1,
      channel: "wa", mode: "copilot", stage: "", result: { action: "none" } }];
    return [];
  });
});

it("mantém o turno em revisão e prepara a sacola somente na entrega normal autorizada", async () => {
  const output = await generate("org", decision, customer, thread);
  expect(output?.reply).toContain("100,00");
  expect(output?.reply).toContain("confirmar no cardápio");
  expect(review(decision, output!)).toBe("pending");
  expect(stub.model).not.toHaveBeenCalled();
  expect(stub.cart).not.toHaveBeenCalled();
  expect(stub.send).not.toHaveBeenCalled();
  await expect(deliver("org", "turn", output!.reply)).rejects.toThrow("stale");
  state = "sending";
  await deliver("org", "turn", output!.reply);
  expect(stub.cart).toHaveBeenCalledWith("org", store.id, "thread",
    [{ product: product.id, qty: 2, size: "g", extras: {}, note: "" }]);
  expect(stub.voice).not.toHaveBeenCalled();
  expect(stub.send).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    organizationId: "org", conversationId: "thread", aiGenerated: true,
    text: expect.stringContaining(store.url + "?carrinho=novo"),
  }));
});

it("revoga o turno se a loja desligar a IA ou o preço mudar entre seleção e envio", async () => {
  const output = await generate("org", decision, customer, thread);
  expect(await valid("org", "turn")).not.toBeNull();
  stub.menu.mockResolvedValueOnce([{ ...store, aiOrders: false }]);
  expect(await valid("org", "turn")).toBeNull();
  state = "sending";
  stub.catalog.mockResolvedValue({ menu: [{ ...product, price: 4400 }] });
  await expect(deliver("org", "turn", output!.reply)).rejects.toThrow("stale");
  expect(stub.cart).not.toHaveBeenCalled();
  expect(stub.send).not.toHaveBeenCalled();
});
