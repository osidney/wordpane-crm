import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CurrentOrder, PurchaseHistory } from "@/components/inbox/conversation-orders";
import { activeDeliveryLabel, type DeliverySnapshot } from "@/lib/shop-delivery";
import { GET } from "@/app/api/conversations/[id]/shop-orders/route";

const mocks = vi.hoisted(() => ({
  session: vi.fn(), scope: vi.fn(), contact: vi.fn(), conversation: vi.fn(), db: vi.fn(),
}));
vi.mock("@/lib/auth/session", () => ({ requireSession: mocks.session }));
vi.mock("@/server/access/authorize", () => ({ authorizeCrmRequest: async () => undefined }));
vi.mock("@/server/access/scope", () => ({ canReadConversation: mocks.scope, canReadContact: mocks.contact }));
vi.mock("@/server/inbox/queries", () => ({ getConversation: mocks.conversation }));
vi.mock("@/server/shop-orders/assistance", () => ({ resolveOrderProducts: vi.fn() }));
vi.mock("@/lib/db", () => ({ getSql: () => mocks.db }));

const delivery: DeliverySnapshot = {
  status: "Pago", payment: "Pago", shipping: "Enviado", tracking: [], url: null,
  deliveryEvents: [{ step: "out_for_delivery", at: null }],
};
const store = {
  count: 23, active: { externalId: "order", connectionId: "store", number: "#1045",
    label: "Em rota de entrega", placedAt: "2026-12-28T10:00:00Z" },
};
const meal = {
  id: "meal", shopId: "shop", shopName: "Forno", number: "43", total: 8900, state: "preparing" as const,
  label: "Em preparo", at: "2026-12-29T10:00:00Z",
};
const food = { orders: [meal], active: meal, count: 1 };
const show = { openFood: vi.fn(), openStore: vi.fn() };

describe("Pedidos em andamento na conversa", () => {
  it.each(["Entregue", "Cancelado", "Concluído", "Devolvido", "Falhou", "Reembolsado", "Encerrado"])(
    "oculta %s, mesmo com evento de envio antigo", status => {
      expect(activeDeliveryLabel({ ...delivery, status })).toBeNull();
    });
  it("ignora compras digitais, estornos e rastreio sem situação conhecida", () => {
    expect(activeDeliveryLabel({ ...delivery, digital: true })).toBeNull();
    expect(activeDeliveryLabel({ ...delivery, payment: "Reembolsado" })).toBeNull();
    expect(activeDeliveryLabel({ ...delivery, shipping: "Entregue" })).toBeNull();
    expect(activeDeliveryLabel({ ...delivery, status: null, shipping: null, deliveryEvents: [] })).toBeNull();
    expect(activeDeliveryLabel(delivery)).toBe("Em rota de entrega");
  });
  it("mantém entrega parcial até confirmar todos os pacotes", () => {
    const partial: DeliverySnapshot = { ...delivery,
      tracking: [{ code: "AB1", url: null }, { code: "AB2", url: null }],
      deliveryEvents: [{ step: "delivered", code: "AB1", at: null }] };
    expect(activeDeliveryLabel(partial)).toBe("Entrega parcial");
    expect(activeDeliveryLabel({ ...partial, deliveryEvents: [...partial.deliveryEvents!,
      { step: "delivered", code: "AB2", at: null }] })).toBeNull();
  });
  it("mostra apenas o ativo mais recente e nunca substitui por uma compra concluída", () => {
    const both = renderToStaticMarkup(createElement(CurrentOrder, { ...show, store, food }));
    expect(both).toContain("Pedido #43 · Em preparo");
    expect(both).not.toContain("1045");
    const after = renderToStaticMarkup(createElement(CurrentOrder, { ...show, store, food: { ...food, active: null } }));
    expect(after).toContain("Pedido #1045 · Em rota de entrega");
    expect(renderToStaticMarkup(createElement(CurrentOrder, {
      ...show, store: { ...store, active: null }, food: { ...food, active: null },
    }))).toBe("");
  });
  it("mantém o histórico do cardápio independente da loja e oculta se indisponível", () => {
    const html = renderToStaticMarkup(createElement(PurchaseHistory, { openFood: show.openFood, food }));
    expect(html).toContain("Pedidos do cardápio");
    expect(html).toContain("Forno");
    expect(html).not.toContain("Lojas e produtos digitais");
    expect(renderToStaticMarkup(createElement(PurchaseHistory, { openFood: show.openFood }))).toBe("");
  });
});

describe("Consulta de resumo do pedido", () => {
  const get = () => GET(new Request("https://crm.test/api/conversations/chat/shop-orders?view=summary"),
    { params: Promise.resolve({ id: "chat" }) });
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv("CRM_STRICT_BROWSER_AUTH", "false");
    mocks.session.mockResolvedValue({ organizationId: "org", userId: "u", role: "owner" });
    mocks.scope.mockResolvedValue(true);
    mocks.contact.mockResolvedValue(true);
    mocks.conversation.mockResolvedValue({ conversation: { isTest: false }, contact: { id: "person", waIdentity: "5511111111111" } });
    mocks.db.mockResolvedValueOnce([{}]);
  });
  it("busca além da primeira página, isola a empresa e retorna apenas o necessário", async () => {
    const row = { ...delivery, ...store.active, id: "store", count: store.count, url: "https://secret.test/" };
    mocks.db.mockReturnValueOnce({ cursor: async function* () {
      yield [{ ...row, digital: true }, { ...row, status: "Entregue" }];
      yield [row];
    } });
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await response.json()).toEqual(store);
    expect(mocks.db.mock.calls[1]?.slice(1)).toEqual(["org", "person"]);
  });
  it("bloqueia conversa ou contato sem acesso antes de consultar os pedidos", async () => {
    mocks.scope.mockResolvedValueOnce(false);
    expect((await get()).status).toBe(404);
    expect(mocks.db).not.toHaveBeenCalled();
    mocks.contact.mockResolvedValueOnce(false);
    expect((await get()).status).toBe(404);
    expect(mocks.db).toHaveBeenCalledTimes(1);
  });
});
