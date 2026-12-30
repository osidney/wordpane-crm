import { z } from "zod";
import { publicTrackingUrl } from "@/lib/shop-tracking-link";
import type {
  ShopDeliveryEvent,
  ShopOrder,
  ShopProvider,
} from "@/lib/shop-orders";
import { mergeDeliveryHistory } from "./delivery-history";

type Step = ShopDeliveryEvent["step"];
type Json = Record<string, unknown>;
type Tracking = ShopOrder["tracking"][number];
export type DeliveryUpdate = Pick<
  ShopOrder,
  "shipping" | "tracking" | "deliveryEvents"
>;

const labels: Record<Step, string> = {
  invoiced: "Faturado",
  preparing: "Em preparação",
  shipped: "Enviado",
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

// Only explicit logistics states. "Pago", "concluído", a tracking code and an
// estimated delivery time by themselves are not evidence of delivery.
const steps: Record<string, Step> = {
  invoiced: "invoiced",
  faturado: "invoiced",
  nota_fiscal_emitida: "invoiced",
  in_preparation: "preparing",
  preparing: "preparing",
  em_preparacao: "preparing",
  dispatched: "shipped",
  shipped: "shipped",
  carrier_picked_up: "received",
  recebido_pela_transportadora: "received",
  received_by_post_office: "received",
  enviado: "shipped",
  pedido_enviado: "shipped",
  enviado_para_transportadora: "shipped",
  em_transporte: "transit",
  em_transito: "transit",
  in_transit: "transit",
  out_for_delivery: "out_for_delivery",
  em_rota_de_entrega: "out_for_delivery",
  saiu_para_entrega: "out_for_delivery",
  soon_deliver: "out_for_delivery",
  delivered: "delivered",
  entregue: "delivered",
  pedido_entregue: "delivered",
  delivery_attempt_failed: "attempted",
  attempted_delivery: "attempted",
  tentativa_de_entrega: "attempted",
  delayed: "exception",
  lost: "exception",
  failure: "exception",
  not_delivered: "exception",
  ocorrencia_na_entrega: "exception",
  problema_na_entrega: "exception",
  returned: "returned",
  returned_to_sender: "returned",
  devolvido: "returned",
  canceled: "cancelled",
  cancelled: "cancelled",
  cancelado: "cancelled",
  pedido_cancelado: "cancelled",
  pronto_para_retirada: "pickup",
  ready_for_pickup: "pickup",
  disponivel_para_retirada: "pickup",
  partially_fulfilled: "partial",
  envio_parcial: "partial",
};

function key(value: unknown) {
  return typeof value === "string"
    ? value
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .replace(/[\s-]+/g, "_")
    : "";
}
export function legacyDeliveryStep(shipping?: string | null): Step | null {
  const status = key(shipping);
  return Object.hasOwn(steps, status) ? steps[status]! : null;
}

const record = (value: unknown): Json =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Json)
    : {};
const list = (value: unknown): Json[] =>
  Array.isArray(value) ? value.slice(0, 200).map(record) : [];
const codeOf = (value: unknown) => {
  const code =
    typeof value === "string" || typeof value === "number"
      ? String(value).trim()
      : "";
  return /^[\p{L}\p{N}][\p{L}\p{N} ./_-]{0,98}$/u.test(code) ? code : null;
};

function instant(value: unknown) {
  // Date-only values have no event time. Midnight UTC would show the wrong day in Brazil.
  if (typeof value !== "string" && typeof value !== "number") return null;
  const raw = String(value);
  const date = /^\d{10}$/.test(raw)
    ? new Date(Number(raw) * 1000)
    : /^\d{4}-\d\d-\d\dT\d\d:\d\d.*(?:Z|[-+]\d\d:?\d\d)$/.test(raw)
      ? new Date(raw)
      : null;
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

const fulfillment = z.object({
  status: z.string().optional(),
  tracking_info: z
    .object({
      code: z.string().nullish(),
      number: z.union([z.string(), z.number()]).nullish(),
      url: z.string().nullish(),
    })
    .nullish(),
  shipping: z.object({ type: z.string().optional() }).nullish(),
  status_history: z
    .array(
      z.object({ to_status: z.string().nullish(), happened_at: z.string().nullish() }),
    )
    .max(200)
    .nullish(),
  tracking_events: z
    .array(z.object({ status: z.string(), happened_at: z.string().nullish() }))
    .max(200)
    .nullish(),
  fulfilled_at: z.string().nullish(),
});
export const nuvemFulfillments = z.array(fulfillment).max(100);

// Normalize the fulfillment resources rather than storing carrier descriptions,
// addresses, coordinates or signed links from the response.
export function deliveryFromOrder(
  provider: ShopProvider,
  order: Json,
  base: Tracking[],
  shipping: string | null,
  status: string | null,
): DeliveryUpdate {
  const tracking: Tracking[] = [];
  const events: ShopDeliveryEvent[] = [];
  const packages: (Step | null)[] = [];
  function track(raw: unknown, url: unknown) {
    const code = codeOf(raw);
    const link = publicTrackingUrl(url, code);
    if (code || link) {
      const prior = tracking.find((t) =>
        code ? t.code === code : t.url === link,
      );
      if (!prior) tracking.push({ code, url: link });
      else prior.url ??= link;
    }
    return code;
  }
  function add(step: Step | null, at: unknown, code: string | null) {
    if (step) events.push({ step, at: instant(at), code });
  }
  function addStatus(raw: unknown, at: unknown, code: string | null) {
    add(legacyDeliveryStep(typeof raw === "string" ? raw : null), at, code);
  }

  for (const t of base) track(t.code, t.url);
  const defaultCode = tracking.length === 1 ? tracking[0]!.code : null;
  if (
    legacyDeliveryStep(status) === "invoiced" ||
    legacyDeliveryStep(shipping) === "invoiced"
  )
    add("invoiced", null, null);
  if (provider === "nuvemshop") {
    const all = list(order.fulfillments);
    const parcels = all.filter(
      (p) => key(record(p.shipping).type) !== "non_shippable",
    );
    if (all.length && !parcels.length) return { tracking: [], shipping: null };
    const sent =
      key(order.shipping_status) === "fulfilled" || !!instant(order.shipped_at);
    if (sent && !parcels.length) add("shipped", order.shipped_at, defaultCode);
    for (const parcel of parcels) {
      const start = events.length;
      const info = record(parcel.tracking_info);
      const code =
        track(info.code ?? info.number, info.url) ??
        (parcels.length === 1 ? defaultCode : null);
      const history = list(parcel.status_history);
      const trace = list(parcel.tracking_events);
      const dispatch = key(parcel.status) === "dispatched";
      // A parcel may report the same dispatch via the order, fulfillment,
      // status history and carrier event. Prefer the carrier's occurrence time.
      const dispatchEvent = trace.find((e) => key(e.status) === "dispatched");
      const dispatchStatus = history.find(
        (e) => key(e.to_status) === "dispatched",
      );
      for (const item of history)
        if (!["dispatched", "delivered"].includes(key(item.to_status)))
          addStatus(item.to_status, item.happened_at, code);
      if (
        dispatchEvent ||
        dispatchStatus ||
        dispatch ||
        (sent && parcels.length === 1)
      ) {
        const when =
          dispatchEvent?.happened_at ??
          dispatchStatus?.happened_at ??
          (parcels.length === 1 ? order.shipped_at : null);
        add("shipped", when ?? (dispatch ? parcel.fulfilled_at : null), code);
      }
      for (const item of trace)
        if (key(item.status) !== "dispatched")
          addStatus(item.status, item.happened_at, code);
      // fulfilled_at may be overwritten when the parcel is delivered.
      const delivered = history.find((e) => key(e.to_status) === "delivered");
      if (
        !trace.some((e) => key(e.status) === "delivered") &&
        (delivered || key(parcel.status) === "delivered")
      )
        add("delivered", delivered?.happened_at ?? parcel.fulfilled_at, code);
      if (!dispatch && key(parcel.status) !== "delivered")
        addStatus(parcel.status, null, code);
      packages.push(
        mergeDeliveryHistory([], events.slice(start)).at(-1)?.step ?? null,
      );
    }
  } else if (provider === "shopify") {
    for (const parcel of list(order.fulfillments)) {
      const start = events.length;
      const tracks = list(parcel.trackingInfo);
      const code = tracks.length === 1 ? codeOf(tracks[0]?.number) : null;
      if (instant(parcel.inTransitAt)) add("transit", parcel.inTransitAt, code);
      for (const item of list(record(parcel.events).nodes))
        addStatus(item.status, item.happenedAt, code);
      if (instant(parcel.deliveredAt))
        add("delivered", parcel.deliveredAt, code);
      addStatus(parcel.displayStatus, null, code);
      packages.push(
        mergeDeliveryHistory([], events.slice(start)).at(-1)?.step ?? null,
      );
    }
  } else if (provider === "mercadolivre") {
    const shipment = record(order.shipment),
      dates = record(shipment.status_history);
    for (const [step, raw] of [
      ["shipped", dates.date_shipped],
      ["exception", dates.date_not_delivered],
      ["delivered", dates.date_delivered],
      ["returned", dates.date_returned],
      ["cancelled", dates.date_cancelled],
    ] as const)
      if (instant(raw)) add(step, raw, defaultCode);
    addStatus(shipment.status, null, defaultCode);
    if (key(shipment.status) === "shipped")
      addStatus(shipment.substatus, null, defaultCode);
  } else if (provider === "woocommerce") {
    const rows = [
      ...list(order.shipment_tracking),
      ...list(order.meta_data)
        .filter(
          (m) =>
            m.key === "_wc_shipment_tracking_items" ||
            m.key === "_ost_tracking_items",
        )
        .flatMap((m) => list(m.value)),
    ];
    for (const item of rows) {
      const code = track(
        item.tracking_number,
        item.tracking_link ?? item.custom_tracking_link,
      );
      if (
        instant(item.date_shipped) ||
        /^\d{4}-\d\d-\d\d$/.test(String(item.date_shipped))
      )
        add("shipped", item.date_shipped, code);
    }
  }
  if (
    (!events.length || events.every((event) => event.step === "invoiced")) &&
    legacyDeliveryStep(shipping) !== "invoiced"
  )
    add(legacyDeliveryStep(shipping), null, defaultCode);
  if (!events.length && legacyDeliveryStep(status) !== "cancelled")
    add(legacyDeliveryStep(status), null, defaultCode);
  if (
    key(shipping) === "envio_parcial" ||
    (packages.length > 1 && new Set(packages).size > 1)
  )
    add("partial", null, null);
  if (legacyDeliveryStep(status) === "cancelled") add("cancelled", null, null);
  const history = mergeDeliveryHistory([], events);
  const last = history.at(-1);
  return {
    tracking,
    shipping: last ? labels[last.step] : shipping,
    ...(history.length ? { deliveryEvents: history } : {}),
  };
}
