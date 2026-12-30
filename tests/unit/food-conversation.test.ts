import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { foodButtonDraft, menuDraft } from "@/components/inbox/food-draft";
import { ConversationFood } from "@/components/inbox/conversation-food";
import { mergeDraft, removeSelection } from "@/components/inbox/shop-draft";
import type { FoodLine, Product } from "@/lib/food";
import { canShareBrief } from "@/lib/agent-brief";
import { canAdviseFood, explainMenu, menuAdvice, prepareMenuReply } from "@/server/food/agent";
import { canSharePayment, foodDraftSchema, foodStatusText, repeatFoodCart } from "@/server/food/conversation";
import { GET, POST } from "@/app/api/conversations/[id]/food/route";
import type { Decision } from "@/lib/agent-team";
import type { ConversationDto } from "@/lib/types";

const stub = vi.hoisted(() => ({
  session: vi.fn(), read: vi.fn(), readContact: vi.fn(), conversation: vi.fn(), enabled: vi.fn(), share: vi.fn(),
  stores: vi.fn(), catalog: vi.fn(), orders: vi.fn(), detail: vi.fn(), events: vi.fn(),
  botMenu: vi.fn(), draft: vi.fn(), sql: vi.fn(),
  request: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({ requireSession: stub.session }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_BASE_URL: "https://crm.test" }) }));
vi.mock("@/lib/db", () => ({ getSql: () => stub.sql }));
vi.mock("@/server/access/authorize", () => ({ authorizeCrmRequest: async () => undefined }));
vi.mock("@/server/access/scope", () => ({ canReadConversation: stub.read, canReadContact: stub.readContact }));
vi.mock("@/components/inbox/shop-events", () => ({ useShopRequest: stub.request }));
vi.mock("@/server/verticals/access", () => ({ verticalActive: stub.enabled }));
vi.mock("@/server/inbox/queries", () => ({ getConversation: stub.conversation }));
vi.mock("@/server/food/cart", () => ({ createFoodShare: stub.share, botMenu: stub.botMenu, draftFoodCart: stub.draft }));
vi.mock("@/server/food/service", () => ({
  foodShops: stub.stores, foodCatalog: stub.catalog, staffOrders: stub.orders,
  staffOrderDetail: stub.detail, orderEvents: stub.events, accepting: () => true, orderPageSize: 25,
}));

const org = "minha-empresa", id = "conversa", contact = "contato", origin = "https://crm.test";
const store = { id: crypto.randomUUID(), name: "Forno", slug: "forno", url: origin + "/cardapio/forno",
  published: true, aiOrders: true, timezone: "America/Sao_Paulo", open: true, paused: false,
  prep: 25, pickup: true, delivery: true, scheduled: false, logo: "", cover: "" };
const customer = { id: contact, organizationId: org, archivedAt: null, waIdentity: "5511999999999" };
const product: Product = { id: crypto.randomUUID(), name: "Margherita", category: "Pizzas", description: "",
  photo: "", available: true, price: 4200, recipe: { sizes: [], groups: [] } };
const encoded = { product: product.id, extras: {}, qty: 2, note: "" };
const item: FoodLine = { name: product.name, qty: 2, extras: [], size: "", cents: 4150, note: "Segredo" };
const order = { id: crypto.randomUUID(), source: "web", number: "35", state: "awaiting", payment: "pix", payState: "pending",
  fulfillment: "delivery", total: 8400, lines: [item], at: "2026-01-01T14:30:00Z", provider: "Segredo", phone: "Segredo" } as const;
const url = store.url + "?carrinho=" + crypto.randomUUID();
const params = { params: Promise.resolve({ id }) };
const endpoint = origin + "/api/conversations/" + id + "/food";
const get = (suffix = "") => GET(new Request(endpoint + suffix), params);
const post = (input: object, site = origin) => POST(new Request(endpoint, {
  method: "POST", headers: { origin: site, "Content-Type": "application/json" }, body: JSON.stringify({ shop: store.id, ...input }),
}), params);

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("APP_BASE_URL", origin);
  vi.stubEnv("CRM_STRICT_BROWSER_AUTH", "false");
  stub.session.mockResolvedValue({ organizationId: org, role: "owner", userId: "u" });
  stub.read.mockResolvedValue(true);
  stub.readContact.mockResolvedValue(true);
  stub.enabled.mockResolvedValue(true);
  stub.conversation.mockResolvedValue({ conversation: { isTest: false, archived: false, aiEnabled: false }, contact: customer });
  stub.stores.mockResolvedValue([store]);
  stub.catalog.mockResolvedValue({ menu: [product], delivery: [] });
  stub.orders.mockResolvedValue([order]);
  stub.detail.mockResolvedValue(order);
  stub.events.mockResolvedValue([{ state: "awaiting", at: order.at }]);
  stub.share.mockResolvedValue({ url, subtotal: 8400 });
  stub.draft.mockResolvedValue({ url, subtotal: 8400 });
  stub.sql.mockResolvedValue([{ message: "Quero 2 margherita" }]);
  stub.botMenu.mockResolvedValue([store]);
});
afterEach(() => vi.unstubAllEnvs());

describe("Cardápio na conversa", () => {
  it("renderiza o painel com o catálogo real da API simulada e bloqueia montagem fora da janela", async () => {
    const data = await (await get()).json();
    stub.request.mockReturnValue({ data });
    const panel = (windowOpen: boolean) => renderToStaticMarkup(createElement(ConversationFood, {
      conversation: { id, windowOpen, humanWindow: null } as ConversationDto,
      endpoint, editor: { insert: { current: null }, select: vi.fn() }, close: vi.fn(), drawer: false,
    }));
    const html = panel(true);
    for (const label of ["Lista", "Link", "Sacola", "Forno", "Margherita", "42,00", "Pedidos do cliente", "Inserir lista na resposta"])
      expect(html).toContain(label);
    expect(panel(false)).toContain("A janela para responder está fechada.");
    expect(stub.request).toHaveBeenCalledWith(endpoint);
    expect(stub.share).not.toHaveBeenCalled();
  });
  it("lista as lojas publicadas do contato sem catálogo e mantém o ativo anterior aos cinco recentes", async () => {
    const summary = { ...order, shopId: store.id, shopName: store.name, count: 8, at: new Date(order.at) };
    const second = { ...summary, shopId: crypto.randomUUID(), shopName: "Filial" };
    stub.sql.mockResolvedValueOnce([
      ...Array.from({ length: 5 }, (_, i) => ({
        ...(i === 0 ? second : summary), state: i === 0 ? "cancelled" : "completed", id: crypto.randomUUID(),
      })),
      summary,
    ]);
    const response = await get("?view=orders");
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    const data = await response.json();
    expect(data.count).toBe(8);
    expect(data.orders).toHaveLength(5);
    expect(data.orders[0]).toMatchObject({ shopName: "Filial", label: "Cancelado" });
    expect(data.active).toEqual({ id: order.id, number: order.number, shopId: store.id, shopName: store.name,
      at: summary.at.toISOString(), total: order.total, state: "awaiting", label: "Aguardando pagamento" });
    expect(JSON.stringify(data)).not.toContain("Segredo");
    expect(stub.sql).toHaveBeenCalledWith(expect.anything(), org, contact, 5);
    expect(stub.stores).not.toHaveBeenCalled();
    expect(stub.catalog).not.toHaveBeenCalled();
    expect(stub.orders).not.toHaveBeenCalled();
    expect(stub.detail).not.toHaveBeenCalled();
    stub.sql.mockResolvedValueOnce([{ ...summary, state: "completed", count: 1 }]);
    expect((await (await get("?view=orders")).json()).active).toBeNull();
    stub.sql.mockResolvedValueOnce([]);
    expect(await (await get("?view=orders")).json()).toEqual({ orders: [], active: null, count: 0 });
  });
  it("abre a loja e destaca um pedido fora da página da cozinha sem disparar uma mensagem", async () => {
    const suffix = "?shop=" + store.id + "&order=" + order.id;
    stub.orders.mockResolvedValueOnce([{ ...order, id: crypto.randomUUID(), number: "76" }]);
    const data = await (await get(suffix)).json();
    expect(stub.detail).toHaveBeenCalledWith(org, store.id, order.id, contact);
    expect(data.orders).toHaveLength(2);
    expect(JSON.stringify(data)).not.toContain("Segredo");
    stub.request.mockReturnValue({ data });
    const panel = (orderId?: string) => renderToStaticMarkup(createElement(ConversationFood, {
      conversation: { id, windowOpen: true } as ConversationDto, orderFocus: { shopId: store.id, orderId },
      endpoint, editor: { insert: { current: null }, select: vi.fn() }, close: vi.fn(), drawer: false,
    }));
    const html = panel(order.id);
    expect(stub.request).toHaveBeenCalledWith(endpoint + suffix);
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-current="true" aria-label="Pedido #35"');
    expect(html).toContain("Inserir andamento");
    expect(html).not.toContain("Inserir lista na resposta");
    expect(panel()).toContain("Pedido #76");
    expect(stub.request).toHaveBeenCalledWith(endpoint + "?shop=" + store.id);
    expect(stub.share).not.toHaveBeenCalled();
  });
  it("não aceita selecionar contato, consultar outra loja no resumo ou pedir histórico sem autorização", async () => {
    for (const suffix of ["?view=orders&contact=outra", "?view=orders&shop=" + store.id, "?order=" + order.id])
      expect((await get(suffix)).status).toBe(422);
    stub.read.mockResolvedValueOnce(false);
    expect((await get("?view=orders")).status).toBe(404);
    stub.detail.mockResolvedValueOnce(null);
    const other = crypto.randomUUID();
    expect((await get("?shop=" + store.id + "&order=" + other)).status).toBe(404);
    expect(stub.detail).toHaveBeenCalledWith(org, store.id, other, contact);
    stub.readContact.mockResolvedValue(false);
    expect((await get("?view=orders")).status).toBe(404);
    expect((await get("?shop=" + store.id + "&order=" + order.id)).status).toBe(404);
    expect((await post({ mode: "status", order: order.id })).status).toBe(404);
    const available = await (await get()).json();
    expect(available).toMatchObject({ history: false, orders: [], menu: [product] });
    expect(stub.sql).not.toHaveBeenCalled();
  });
  it("restringe a organização, loja e contato e oculta valores privados no histórico", async () => {
    const res = await get();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const data = await res.json();
    expect(JSON.stringify(data)).not.toContain("Segredo");
    expect(data.orders[0].repeat).toEqual([encoded]);
    expect(stub.orders).toHaveBeenCalledWith(org, store.id, contact, { page: 1, search: "" });
    expect((await get("?shop=" + crypto.randomUUID())).status).toBe(404);
    expect((await post({ mode: "menu", shop: crypto.randomUUID() })).status).toBe(404);
    expect(stub.share).not.toHaveBeenCalled();
  });
  it("veda preparação em modo leitura e histórico sem permissão de contatos", async () => {
    stub.session.mockResolvedValue({ organizationId: org, role: "member", userId: "u",
      access: { policy: { scope: "all", triage: true, modules: { inbox: "operate", food: "read", contacts: "none" } } } });
    const data = await (await get()).json();
    expect(data.writable).toBe(false);
    expect((await get("?view=orders")).status).toBe(404);
    expect((await get("?shop=" + store.id + "&order=" + order.id)).status).toBe(404);
    expect(stub.sql).not.toHaveBeenCalled();
    expect(stub.detail).not.toHaveBeenCalled();
    expect(stub.orders).not.toHaveBeenCalled();
    expect((await post({ mode: "menu" })).status).toBe(404);
    expect(stub.share).not.toHaveBeenCalled();
  });
  it("recusa acesso revogado, grupos, simulações, outro domínio e módulo desligado", async () => {
    expect((await post({ mode: "menu" }, "https://outro.test")).status).toBe(403);
    stub.read.mockResolvedValueOnce(false);
    expect((await get()).status).toBe(404);
    stub.enabled.mockResolvedValueOnce(false);
    expect((await post({ mode: "menu" })).status).toBe(404);
    for (const row of [
      { conversation: { isTest: true }, contact: customer },
      { conversation: {}, contact: { ...customer, organizationId: "outra" } },
      { conversation: {}, contact: { ...customer, waIdentity: "uazacct:x:123456@g.us" } },
    ]) {
      stub.conversation.mockResolvedValueOnce(row);
      expect((await get()).status).toBe(404);
    }
    expect(stub.share).not.toHaveBeenCalled();
  });
  it("não aceita destinatário, mudança de subtotal, listas repetidas ou invasão por pedido de outro contato", async () => {
    expect((await post({ mode: "menu", contact: "outro" })).status).toBe(422);
    expect((await post({ mode: "cart", items: [encoded], expected: 8050 })).status).toBe(409);
    expect(foodDraftSchema.safeParse({ shop: store.id, mode: "selection", selection: [product.id, product.id] }).success).toBe(false);
    stub.detail.mockResolvedValueOnce(null);
    expect((await post({ mode: "status", order: order.id })).status).toBe(404);
    expect(stub.detail).toHaveBeenCalledWith(org, store.id, order.id, contact);
  });
  it("permite criar link pelo atendente com a IA desligada e sem comprar ou enviar", async () => {
    const res = await post({ mode: "selection", selection: [product.id] });
    expect(res.status).toBe(200);
    expect(stub.share).toHaveBeenCalledWith(org, store.id, id, "selection", [], [product.id], "u");
    const draft = menuDraft({ shop: store, menu: [product] }, { mode: "selection", shop: store.id, selection: [product.id] }, url);
    const text = mergeDraft("Olá!", undefined, draft);
    expect(text).toContain("Margherita");
    expect(text).toContain("42,00");
    expect(removeSelection(text, draft)).toBe("Olá!");
    expect(foodButtonDraft(text, draft)?.buttons[0]?.id).toBe(url);
    expect(foodButtonDraft(text.replace(url, ""), draft)).toBeUndefined();
    expect(foodButtonDraft("a".repeat(1100) + text, draft)).toBeUndefined();
  });
  it("mostra o link do pedido e não o do provedor somente em cobranças pendentes", async () => {
    const result = await (await post({ mode: "payment", order: order.id })).json();
    expect(result.url).toBe(store.url + "/pedido/" + order.id);
    expect(canSharePayment({ ...order, payment: "card" })).toBe(true);
    expect(canSharePayment({ ...order, source: "ifood" })).toBe(false);
    stub.detail.mockResolvedValueOnce({ ...order, payState: "paid" });
    expect((await post({ mode: "payment", order: order.id })).status).toBe(409);
  });
  it("indica etapas reais e pendentes, sem inventar horários, entrega de retirada ou fluxo após cancelamento", () => {
    const events = [{ state: "dispatched" as const, at: order.at }];
    const status = foodStatusText(store, { ...order, state: "dispatched" }, events);
    expect(status).toMatch(/✅ Saiu para entrega .*11:30/);
    expect(status).toContain("⬜ Entregue");
    expect(status).not.toContain("✅ Em preparo");
    expect(foodStatusText(store, { ...order, fulfillment: "pickup" }, [])).not.toContain("Saiu para entrega");
    expect(foodStatusText(store, { ...order, state: "cancelled" }, [])).not.toContain("⬜");
  });
  it("não repete itens ambíguos nem observações e usa o preço atual", () => {
    expect(repeatFoodCart([item], [product, { ...product, id: crypto.randomUUID() }])).toBeNull();
    expect(repeatFoodCart([{ ...item, cartItem: { ...encoded, note: "Não copiar" } }], [product])).toEqual([encoded]);
    expect(repeatFoodCart([item], [{ ...product, available: false }])).toBeNull();
  });
});

describe("Cardápio no agente nativo", () => {
  it("exige permissão de catálogo, módulo explicitamente selecionado e turno de atendimento", () => {
    const decision = { mode: "auto", agent: { permissions: ["catalog"], policy: { businessModules: ["food"] } } } as Decision;
    expect(canAdviseFood(decision)).toBe(true);
    expect(canAdviseFood({ ...decision, mode: "observe" })).toBe(false);
    expect(canAdviseFood({ ...decision, agent: { ...decision.agent!, permissions: [] } })).toBe(false);
    expect(canShareBrief({ food: { store } }, {})).toBe(false);
  });
  it("só cria uma sacola ao entregar uma resposta aprovada com todos os itens reconhecidos", async () => {
    const advice = await menuAdvice(org, id);
    expect(advice?.items).toEqual([encoded]);
    expect(stub.draft).not.toHaveBeenCalled();
    expect(await prepareMenuReply(org, id, advice!, "Editado")).toBe("Editado");
    expect(stub.draft).not.toHaveBeenCalled();
    expect(await prepareMenuReply(org, id, advice!, advice!.reply)).toContain(url);
    expect(stub.draft).toHaveBeenCalledWith(org, store.id, id, [encoded]);
    expect(explainMenu("Quero margherita e uma surpresa", store, [product])?.items).toBeUndefined();
    expect(explainMenu("Quero margherita sem queijo", store, [product])).toBeNull();
    expect(explainMenu("Quero 45 margherita", store, [product])?.items).toBeUndefined();
  });
  it("sugere um complemento disponível em vez de acrescentá-lo e nunca mistura lojas", async () => {
    const advice = explainMenu("O que combina com Margherita?", store, [product,
      { ...product, id: crypto.randomUUID(), name: "Suco", category: "Bebidas" }]);
    expect(advice?.reply).toContain("Suco");
    expect(advice?.items).toBeUndefined();
    stub.botMenu.mockResolvedValueOnce([{ ...store, aiOrders: false }]);
    expect(await menuAdvice(org, id)).toBeNull();
    stub.botMenu.mockResolvedValueOnce([store, { ...store, name: "Café" }]);
    expect(await menuAdvice(org, id)).toBeNull();
    expect(await menuAdvice(org, id, 2000, "Outra mensagem")).toBeNull();
  });
});
