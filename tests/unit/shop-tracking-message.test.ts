import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ShopOrderDetails } from "@/components/inbox/shop-order-details";
import { customerOrderMessage, deliveryStatus, deliveryTimeline, trackingMessage } from "@/lib/shop-delivery";
import type { ShopOrderCard } from "@/lib/shop-orders";

const order: ShopOrderCard = {
  externalId: "a", connectionId: "s", store: "Serra", platform: "Nuvemshop", number: "#1048",
  placedAt: "2026-12-25T12:59:00Z", syncedAt: "2026-12-28T12:59:00Z",
  status: "Pago", payment: "Pago", shipping: "Enviado", amount: 39, currency: "BRL",
  items: [{ name: "Café da Serra", quantity: 2 }], url: "https://shop.example/admin/1048",
  deliveryEvents: [
    { step: "invoiced", at: null },
    { step: "shipped", at: "2026-12-26T14:30:00Z" },
    { step: "out_for_delivery", at: "2026-12-28T11:00:00Z" },
  ],
  tracking: [{ code: "AB123BR", url: "https://tracking.example/%s" }],
};

function render(card: ShopOrderCard) {
  return renderToStaticMarkup(createElement(ShopOrderDetails, {
    order: card, draft: customerOrderMessage(card), includeSummary: true,
    setIncludeSummary: trackingMessage(card) ? () => {} : undefined,
  }));
}

describe("Pedido do cliente e mensagem de rastreio", () => {
  it("agrupa os dados do pedido e oferece apenas uma seleção", () => {
    const html = render(order);
    expect(html.match(/type="checkbox"/g)).toHaveLength(1);
    expect(html).toContain("Incluir resumo do pedido");
    expect(html).toContain("Histórico de entrega");
    expect(html).toContain("Entrega pendente");
    expect(html).not.toMatch(/Situação<\/dt><dd[^>]*>Pago/);
    expect(customerOrderMessage(order)).toContain("2 × Café da Serra");
    expect(customerOrderMessage(order)).toMatch(/Valor total: R\$\s39,00/);
  });

  it("insere só o rastreio, com datas locais e sem confundir rota com entrega", () => {
    const text = customerOrderMessage(order, false);
    expect(text).toBe(trackingMessage(order));
    expect(text).toContain("✅ Pedido faturado\n✅ Pedido enviado · 26/12/2026, 11:30");
    expect(text).toContain("✅ Em rota de entrega · 28/12/2026, 08:00\n◯ Entrega pendente");
    expect(text).toContain("https://tracking.example/AB123BR");
    expect(text).not.toMatch(/Café da Serra|Valor total|admin|✅ Entregue/);
  });

  it("não deduz faturamento ou envio pelo pagamento nem inventa horários", () => {
    const tracking = trackingMessage({ ...order, shipping: null, deliveryEvents: [] });
    expect(tracking).toContain("✅ Pagamento confirmado");
    expect(tracking).not.toMatch(/faturado|enviado|2026|✅ Entregue/);
    const basic = { ...order, deliveryEvents: [], tracking: [], shipping: null };
    expect(trackingMessage(basic)).toBe("");
    expect(render(basic)).not.toContain('type="checkbox"');
  });

  it("mantém compra digital sem dados de transporte ou link de acesso na mensagem", () => {
    const digital = { ...order, digital: true, platform: "Hotmart", status: "Concluído",
      access: "Liberado", accessUrl: "https://private.example/user/session" };
    const html = render(digital);
    expect(html).toContain("Acesso e assinatura");
    expect(html).not.toMatch(/type="checkbox"|Entrega pendente|Histórico de entrega/);
    expect(customerOrderMessage(digital)).toContain("Acesso ao produto: Liberado");
    expect(customerOrderMessage(digital)).not.toMatch(/https:|rastreio|Em rota/i);
    expect(trackingMessage(digital)).toBe("");
  });

  it("mantém pendente a segunda remessa e conclui ao receber sua confirmação", () => {
    const partial: ShopOrderCard = { ...order, deliveryEvents: [
      { step: "shipped", code: "B", at: null }, { step: "delivered", code: "AB123BR", at: null },
    ] };
    expect(deliveryStatus(partial)).toBe("Entrega parcial");
    expect(trackingMessage(partial)).toContain("◯ Entrega pendente · B");
    partial.deliveryEvents!.push({ step: "delivered", code: "B", at: null });
    expect(deliveryStatus(partial)).toBe("Entregue");
    expect(trackingMessage(partial)).not.toContain("pendente");
  });

  it("marca ocorrências e encerra a linha do tempo no cancelamento", () => {
    const cancelled: ShopOrderCard = { ...order, status: "Cancelado",
      deliveryEvents: [{ step: "attempted", at: null }] };
    expect(trackingMessage(cancelled)).toContain("⚠️ Tentativa de entrega\n⚠️ Cancelado");
    expect(deliveryTimeline(cancelled).some(step => step.state === "pending")).toBe(false);
  });

  it("não inclui URLs internas, códigos adulterados ou links repetidos", () => {
    const msg = trackingMessage({ ...order,
      deliveryEvents: [{step:"shipped", code:"item\nhttps://private.example", at:null}],
      tracking: [...order.tracking, ...order.tracking,
        { code: null, url: order.url }, { code: "X", url: "https://ship.example/?token=123" },
        { code: null, url: "javascript:void(0)" }] });
    expect(msg.match(/https:/g)).toHaveLength(1);
    expect(msg).not.toMatch(/private|token|admin|javascript/);
  });
});
