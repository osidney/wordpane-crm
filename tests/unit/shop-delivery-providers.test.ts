import { beforeEach, describe, expect, it, vi } from "vitest";
import { shopJson, ShopSyncError } from "@/server/shop-orders/http";
import {
  normalizeShopOrder,
  pullNuvemDelivery,
  pullShopOrders,
  type ShopSource,
} from "@/server/shop-orders/providers";

vi.mock("@/server/shop-orders/http", () => ({
  ShopSyncError: class extends Error {},
  shopJson: vi.fn(),
}));
vi.mock("node:timers/promises", () => ({ setTimeout: vi.fn(async () => {}) }));
const mock = vi.mocked(shopJson);
const source: ShopSource = {
  provider: "nuvemshop",
  account: "17",
  credentials: { token: "test" },
};
const dispatch = "2026-11-01T11:11:11-03:00",
  route = "2026-11-03T08:00:00-03:00";
const parcel = {
  status: "DISPATCHED",
  shipping: { type: "ship" },
  tracking_info: { code: "ABC123", url: "https://carrier.example/ABC123" },
  status_history: [
    { to_status: "IN_PREPARATION", happened_at: "2026-10-31T12:00:00-03:00" },
    { to_status: "DISPATCHED", happened_at: dispatch },
  ],
  tracking_events: [
    {
      status: "out_for_delivery",
      happened_at: route,
      address: "Endereço privado",
      description: "informação interna",
    },
    { status: "dispatched", happened_at: dispatch },
    { status: "in_transit", happened_at: "2026-11-02T15:42:13Z" },
    { status: "custom_pack", estimated_delivery_at: route },
  ],
};
const collect = async (shop = source) => {
  const batches = [];
  for await (const page of pullShopOrders(
    shop,
    new Date("2026-11-01T00:00:00Z"),
  ))
    batches.push(...page);
  return batches;
};
beforeEach(() => {
  mock.mockReset();
});

describe("histórico da entrega da Nuvemshop", () => {
  it("usa horários informados pela transportadora e ignora descrição, endereço e previsão", async () => {
    mock
      .mockResolvedValueOnce([
        {
          id: 42,
          shipping_status: "fulfilled",
          shipping_tracking_number: "ABC123",
          fulfillments: [{ status: "DISPATCHED" }],
        },
      ])
      .mockResolvedValueOnce([parcel]);
    const [order] = await collect();
    expect(mock.mock.calls[0]![0].searchParams.get("aggregates")).toBe(
      "fulfillment_orders",
    );
    expect(mock.mock.calls[1]![0].pathname).toBe(
      "/v1/17/orders/42/fulfillment-orders",
    );
    expect(order?.shipping).toBe("Em rota de entrega");
    expect(order?.deliveryEvents?.map((e) => e.step)).toEqual([
      "preparing",
      "shipped",
      "transit",
      "out_for_delivery",
    ]);
    expect(order?.deliveryEvents?.at(-1)).toEqual({
      step: "out_for_delivery",
      code: "ABC123",
      at: "2026-11-03T11:00:00.000Z",
    });
    expect(order?.tracking).toEqual([
      { code: "ABC123", url: "https://carrier.example/ABC123" },
    ]);
    expect(JSON.stringify(order)).not.toMatch(/privado|interna|custom_pack/);
  });
  it("distingue postagem e recebimento pela transportadora mesmo com histórico incompleto", async () => {
    mock.mockResolvedValueOnce([{
      status: "DISPATCHED",
      tracking_info: { code: null, number: "PAC001" },
      status_history: [{ to_status: null, happened_at: null }],
      tracking_events: [
        { status: "dispatched", happened_at: dispatch },
        { status: "received_by_post_office", happened_at: "2026-11-02T10:30:00Z" },
        { status: "out_for_delivery", happened_at: route },
      ],
    }]);
    const update = await pullNuvemDelivery(source, "42");
    expect(update?.tracking).toEqual([{ code: "PAC001", url: null }]);
    expect(update?.deliveryEvents?.map((e) => e.step)).toEqual([
      "shipped", "received", "out_for_delivery",
    ]);
  });
  it("poupa chamadas quando a loja já retorna histórico e identifica remessas parciais", async () => {
    mock.mockResolvedValueOnce([
      {
        id: 51,
        fulfillments: [
          parcel,
          {
            status: "DELIVERED",
            tracking_info: { code: "DEF456" },
            tracking_events: [
              { status: "delivered", happened_at: "2026-11-04T07:15:15Z" },
            ],
          },
        ],
      },
    ]);
    const [order] = await collect();
    expect(mock).toHaveBeenCalledTimes(1);
    expect(order?.shipping).toBe("Envio parcial");
    expect(order?.deliveryEvents?.at(-2)?.code).toBe("DEF456");
    expect(order?.deliveryEvents?.at(-1)?.step).toBe("partial");
  });
  it("mantém a consulta de pedidos básica sem a permissão adicional e interrompe novas tentativas", async () => {
    mock
      .mockRejectedValueOnce(new ShopSyncError("HTTP 403"))
      .mockResolvedValueOnce(
        [1, 2, 3].map((id) => ({
          id,
          shipping_status: "fulfilled",
          shipping_tracking_number: "AB" + id,
        })),
      )
      .mockRejectedValueOnce(new ShopSyncError("HTTP 403"));
    const orders = await collect();
    expect(orders).toHaveLength(3);
    expect(mock).toHaveBeenCalledTimes(3);
    expect(mock.mock.calls[1]![0].searchParams.has("aggregates")).toBe(false);
    expect(orders[0]?.deliveryEvents).toEqual([
      { step: "shipped", code: "AB1", at: null },
    ]);
  });
  it("limita o enriquecimento por sincronização", async () => {
    mock
      .mockResolvedValueOnce(
        Array.from({ length: 30 }, (_, i) => ({
          id: i + 1,
          shipping_status: "fulfilled",
        })),
      )
      .mockResolvedValue([parcel]);
    expect(await collect()).toHaveLength(30);
    expect(mock).toHaveBeenCalledTimes(6);
  });
  it("consulta isolada de remessa valida o ID e evita transformar payload inválido em status", async () => {
    expect(await pullNuvemDelivery(source, "1/../a")).toBeNull();
    expect(mock).not.toHaveBeenCalled();
    mock.mockResolvedValueOnce({}).mockResolvedValueOnce([parcel]);
    expect(await pullNuvemDelivery(source, "42")).toBeNull();
    expect(await pullNuvemDelivery(source, "42")).toMatchObject({
      shipping: "Em rota de entrega",
    });
  });
  it("não inventa despacho para uma compra digital, entrega ou nota fiscal a partir de pagamento", () => {
    expect(
      normalizeShopOrder(
        "nuvemshop",
        {
          id: 12,
          payment_status: "paid",
          shipping_status: "fulfilled",
          fulfillments: [
            { shipping: { type: "non-shippable" }, status: "DELIVERED" },
          ],
        },
        "17",
      )?.deliveryEvents,
    ).toBeUndefined();
    expect(
      normalizeShopOrder(
        "nuvemshop",
        { id: 13, payment_status: "paid", shipping_tracking_number: "AB" },
        "17",
      )?.deliveryEvents,
    ).toBeUndefined();
    const done = normalizeShopOrder(
      "nuvemshop",
      { id: 14, fulfillments: [{ status: "DELIVERED", fulfilled_at: route }] },
      "17",
    );
    expect(done?.deliveryEvents).toEqual([
      { step: "delivered", at: "2026-11-03T11:00:00.000Z", code: null },
    ]);
  });
});
describe("entregas das outras plataformas", () => {
  it("Shopify não confirma transporte de um item digital apenas atendido", () => {
    const order = normalizeShopOrder(
      "shopify",
      {
        id: "123",
        displayFulfillmentStatus: "FULFILLED",
        fulfillments: [{ displayStatus: "FULFILLED" }],
      },
      "test.myshopify.com",
    );
    expect(order?.deliveryEvents).toBeUndefined();
    expect(order?.shipping).toBeNull();
  });
  it("Shopify mantém o histórico real e evita duplicar datas do painel", async () => {
    mock.mockResolvedValueOnce({
      data: {
        orders: {
          nodes: [
            {
              id: "9",
              displayFulfillmentStatus: "FULFILLED",
              fulfillments: [
                {
                  displayStatus: "OUT_FOR_DELIVERY",
                  trackingInfo: [{ number: "TR-1" }],
                  inTransitAt: dispatch,
                  events: {
                    nodes: [
                      { status: "IN_TRANSIT", happenedAt: dispatch },
                      { status: "OUT_FOR_DELIVERY", happenedAt: route },
                    ],
                  },
                },
              ],
            },
          ],
        },
      },
    });
    const [order] = await collect({
      ...source,
      provider: "shopify",
      account: "test.myshopify.com",
    });
    expect(mock.mock.calls[0]![3]).toContain("events(last: 8)");
    expect(order?.deliveryEvents?.map((e) => e.step)).toEqual([
      "transit",
      "out_for_delivery",
    ]);
    expect(order?.deliveryEvents?.at(-1)?.code).toBe("TR-1");
  });
  it("Shopify sem acesso a eventos tenta a consulta anterior preservando o catálogo", async () => {
    mock
      .mockResolvedValueOnce({ errors: [{ message: "Access denied" }] })
      .mockResolvedValueOnce({ data: { orders: { nodes: [{ id: "9" }] } } });
    expect(
      await collect({
        ...source,
        provider: "shopify",
        catalogEnabled: true,
        account: "test.myshopify.com",
      }),
    ).toHaveLength(1);
    expect(mock.mock.calls[1]![3]).not.toContain("events(");
    expect(mock.mock.calls[1]![3]).toContain("variant { id }");
  });
  it("Mercado Livre separa o despacho da saída para entrega e não usa data estimada", () => {
    const order = normalizeShopOrder(
      "mercadolivre",
      {
        id: "7",
        shipment: {
          status: "shipped",
          substatus: "out_for_delivery",
          tracking_number: "AB1",
          status_history: { date_shipped: dispatch, date_delivered: null },
          estimated_delivery_time: { date: route },
        },
      },
      "17",
    );
    expect(order?.deliveryEvents).toEqual([
      { step: "shipped", at: "2026-11-01T14:11:11.000Z", code: "AB1" },
      { step: "out_for_delivery", at: null, code: "AB1" },
    ]);
  });
  it("WooCommerce usa o plugin de rastreio, nunca deduz entrega do estado concluído", () => {
    const w = normalizeShopOrder(
      "woocommerce",
      {
        id: 87,
        status: "completed",
        meta_data: [
          {
            key: "_wc_shipment_tracking_items",
            value: [
              {
                tracking_number: "ABC 1",
                date_shipped: "2026-11-01",
                custom_tracking_link: "https://carrier.example/t/%1$s",
              },
            ],
          },
        ],
      },
      "https://store.example",
    );
    expect(w?.tracking).toEqual([
      { code: "ABC 1", url: "https://carrier.example/t/ABC%201" },
    ]);
    expect(w?.deliveryEvents).toEqual([
      { step: "shipped", code: "ABC 1", at: null },
    ]);
    expect(
      normalizeShopOrder(
        "woocommerce",
        { id: 87, status: "completed", date_paid: "2026-11-01" },
        "https://store.example",
      )?.deliveryEvents,
    ).toBeUndefined();
  });
  it("só registra faturamento com indicação explícita", () => {
    expect(
      normalizeShopOrder(
        "yampi",
        { id: 87, status: { data: { name: "Nota fiscal emitida" } } },
        "example",
      )?.deliveryEvents?.[0]?.step,
    ).toBe("invoiced");
    expect(
      normalizeShopOrder(
        "lojaintegrada",
        { numero: 89, situacao: { nome: "Pedido enviado" } },
        "example",
      )?.deliveryEvents?.[0]?.step,
    ).toBe("shipped");
  });
});
