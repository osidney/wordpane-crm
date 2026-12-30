import { publicTrackingUrl } from "./shop-tracking-link";
import type { ShopDeliveryEvent, ShopOrderCard } from "./shop-orders";

export type DeliverySnapshot = Pick<ShopOrderCard,
  "status" | "payment" | "shipping" | "deliveryEvents" | "tracking" | "url" | "access" | "digital">;

type Step = ShopDeliveryEvent["step"];
export type DeliveryStep = {
  label: string;
  state: "done" | "pending" | "issue";
  at: string | null;
  code?: string | null;
};

const labels: Record<Step, string> = {
  invoiced: "Pedido faturado",
  preparing: "Em preparação",
  shipped: "Pedido enviado",
  received: "Recebido pela transportadora",
  transit: "Em transporte",
  out_for_delivery: "Em rota de entrega",
  delivered: "Entregue",
  attempted: "Tentativa de entrega",
  exception: "Ocorrência na entrega",
  returned: "Devolvido",
  cancelled: "Cancelado",
  pickup: "Pronto para retirada",
  partial: "Envio parcial",
};
const issues = new Set<Step>([
  "attempted",
  "exception",
  "returned",
  "cancelled",
]);
const terminal = new Set<Step>(["delivered", "returned", "cancelled"]);
const isFinal = (step?: Step) => step !== undefined && terminal.has(step);
// Legacy snapshots can have a current state and a tracking link but no event log.
const current = new Map<string, Step>([
  ["Enviado", "shipped"],
  ["Recebido pela transportadora", "received"],
  ["Entregue", "delivered"],
  ["Em transporte", "transit"],
  ["Em rota de entrega", "out_for_delivery"],
  ["Saiu para entrega", "out_for_delivery"],
  ["Faturado", "invoiced"],
  ["Envio parcial", "partial"],
  ["Pronto para retirada", "pickup"],
  ["Devolvido", "returned"],
  ["Cancelado", "cancelled"],
]);

const dates = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});
function date(value?: string | null) {
  return value && Number.isFinite(Date.parse(value))
    ? dates.format(new Date(value))
    : "";
}
function inline(s: string) {
  return s
    .replace(/[\p{Cc}\p{Cf}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function trackingCode(value?: string | null) {
  const code = value?.trim();
  return code && /^[\p{L}\p{N}][\p{L}\p{N} ./_-]{0,98}$/u.test(code)
    ? code
    : null;
}

export function trackingLinks(order: DeliverySnapshot) {
  if (order.digital) return [];
  const links: ShopOrderCard["tracking"] = [];
  for (const t of order.tracking) {
    const code = trackingCode(t.code);
    const publicUrl = publicTrackingUrl(t.url, code);
    const url = publicUrl === order.url ? null : publicUrl;
    if (!url && !code) continue;
    const existing = links.find(
      (e) =>
        (code && e.code === code && (!e.url || !url || e.url === url)) ||
        (url && e.url === url && (!e.code || !code)),
    );
    if (existing) {
      existing.url ??= url;
      existing.code ??= code;
    } else links.push({ code, url });
  }
  return links;
}

function eventsFor(order: DeliverySnapshot): ShopDeliveryEvent[] {
  const entries = (order.deliveryEvents ?? []).filter((e) =>
    Object.hasOwn(labels, e.step),
  );
  const status =
    current.get(order.shipping ?? "") ?? current.get(order.status ?? "");
  if (!entries.length && status && order.status !== "Cancelado")
    return [{ step: status, at: null }];
  if (
    order.status === "Cancelado" &&
    !entries.some((e) => e.step === "cancelled")
  ) {
    return [...entries, { step: "cancelled", at: null }];
  }
  return entries;
}

export function deliveryTimeline(order: DeliverySnapshot): DeliveryStep[] {
  if (order.digital) return [];
  const events = eventsFor(order);
  const links = trackingLinks(order);
  if (!events.length && !links.length) return [];
  const steps: DeliveryStep[] = [];
  if (order.payment === "Pago")
    steps.push({ label: "Pagamento confirmado", state: "done", at: null });
  const codes = new Set(
    [...links.map((t) => t.code), ...events.map((e) => trackingCode(e.code))].filter(
      (c): c is string => !!c,
    ),
  );
  const last = new Map<string, Step>();
  for (const event of events) {
    const code = trackingCode(event.code);
    last.set(code ?? "", event.step);
    steps.push({
      label: labels[event.step],
      state: issues.has(event.step) ? "issue" : "done",
      at: date(event.at) ? event.at : null,
      ...(codes.size > 1 && code ? { code } : {}),
    });
  }
  // A parcel marked delivered does not confirm the rest of the shipment.
  const cancelled =
    order.status === "Cancelado" || last.get("") === "cancelled";
  if (!cancelled && codes.size > 1 && !isFinal(last.get(""))) {
    for (const code of codes) {
      if (!isFinal(last.get(code)))
        steps.push({ label: "Entregue", code, at: null, state: "pending" });
    }
  } else if (!cancelled && !isFinal(events.at(-1)?.step)) {
    steps.push({ label: "Entregue", at: null, state: "pending" });
  }
  return steps;
}

export function deliveryStatus(order: DeliverySnapshot) {
  if (order.digital) return order.access ?? order.status;
  if (
    order.status === "Cancelado" ||
    order.status === "Reembolsado" ||
    order.status === "Falhou"
  )
    return order.status;
  const entries = eventsFor(order);
  const last = entries.at(-1);
  if (
    last?.step === "delivered" &&
    deliveryTimeline(order).some((e) => e.state === "pending")
  )
    return "Entrega parcial";
  return last ? labels[last.step] : (order.shipping ?? order.status);
}

const closed = new Set(["Encerrado", "Cancelado", "Reembolsado", "Falhou", "Entregue", "Devolvido", "Concluído"]);
const inProgress = new Set([
  "Pendente", "Aguardando pagamento", "Em processamento", "Em aberto", "Em espera", "Pago",
  "Pronto para envio", "Aguardando preparação", "Não enviado", "Cancelamento em análise",
  "Entrega parcial", ...Object.values(labels).filter(label => !closed.has(label)),
]);

/** Só sinalize uma entrega real em curso. Um código de rastreio, sozinho, não confirma a situação. */
export function activeDeliveryLabel(order: DeliverySnapshot) {
  if (order.digital || closed.has(order.status ?? "") || closed.has(order.payment ?? "")) return null;
  const label = deliveryStatus(order);
  if (closed.has(order.shipping ?? "") && label !== "Entrega parcial") return null;
  return label && inProgress.has(label) ? label : null;
}

function trackingLines(order: ShopOrderCard) {
  const links = trackingLinks(order);
  if (order.digital || (!links.length && !order.deliveryEvents?.length))
    return [];
  const lines = deliveryTimeline(order).map((entry) => {
    const icon =
      entry.state === "done" ? "✅" : entry.state === "issue" ? "⚠️" : "◯";
    const label = entry.state === "pending" ? "Entrega pendente" : entry.label;
    return [icon + " " + label, entry.code, date(entry.at)]
      .filter(Boolean)
      .join(" · ");
  });
  for (const link of links) {
    lines.push("");
    if (link.code) lines.push("Código de rastreio: " + link.code);
    if (link.url) lines.push(link.url);
  }
  return lines;
}

const heading = (o: ShopOrderCard) =>
  (o.digital ? "Compra " : "Pedido ") +
  inline(o.number) +
  " · " +
  inline(o.store);
export function trackingMessage(order: ShopOrderCard) {
  const lines = trackingLines(order);
  return lines.length
    ? [heading(order), "", "Rastreio da entrega", ...lines].join("\n")
    : "";
}

export function customerOrderMessage(
  order: ShopOrderCard,
  includeSummary = true,
) {
  const tracking = trackingLines(order);
  if (!includeSummary && tracking.length)
    return [heading(order), "", "Rastreio da entrega", ...tracking].join("\n");
  const lines = [heading(order)];
  const add = (key: string, value?: string | null) => {
    if (value) lines.push(key + ": " + inline(value));
  };
  add("Data", date(order.placedAt));
  if (order.status !== order.payment) add("Situação", order.status);
  if (!tracking.length || order.payment !== "Pago")
    add("Pagamento", order.payment);
  if (
    order.amount !== null &&
    Number.isFinite(order.amount) &&
    order.currency &&
    /^[A-Z]{3}$/.test(order.currency)
  ) {
    add(
      "Valor total",
      order.amount.toLocaleString("pt-BR", {
        style: "currency",
        currency: order.currency,
      }),
    );
  }
  if (order.items.length) {
    lines.push("", order.digital ? "Produtos da compra" : "Itens do pedido");
    for (const item of order.items)
      lines.push("• " + item.quantity + " × " + inline(item.name));
  }
  if (order.digital) {
    if (order.access || order.subscription || date(order.renewalAt))
      lines.push("");
    add("Acesso ao produto", order.access);
    add("Assinatura", order.subscription);
    add("Próxima renovação", date(order.renewalAt));
  } else if (tracking.length) {
    lines.push("", "Rastreio da entrega", ...tracking);
  } else if (order.shipping) {
    lines.push("");
    add("Entrega", order.shipping);
  }
  return lines.join("\n");
}
