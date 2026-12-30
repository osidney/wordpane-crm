"use client";

import { BookOpen, Check, ChevronRight, Clock3, Link2, Repeat2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ShopOrderCard } from "@/lib/shop-orders";
import { httpsUrl, orderAmount, orderDate } from "./shop-order-details";
import { accessDraft, trackingDraft, type ShopDraft } from "./shop-draft";
import { deliveryStatus as state, deliveryTimeline, trackingLinks } from "@/lib/shop-delivery";
import styles from "./conversation-shop.module.css";

const shortLabels = new Map([
  ["Pagamento confirmado", "Pago"], ["Pedido faturado", "Faturado"], ["Pedido enviado", "Enviado"],
  ["Recebido pela transportadora", "Coletado"], ["Em rota de entrega", "Em rota"], ["Tentativa de entrega", "Tentativa"], ["Ocorrência na entrega", "Ocorrência"],
]);

function Progress({ order }: { order: ShopOrderCard }) {
  const steps = deliveryTimeline(order);
  if (!steps.length) return null;
  // Keep the full history in the details. On the compact card show at most
  // four milestones and always keep the latest event and the pending delivery.
  const recent = steps.length <= 4 ? steps : [steps[0]!, ...steps.slice(-3)];
  return <div className={styles.route} aria-label="Progresso da entrega" role="group">
    {recent.map(({ label, state: status, code }, i) => <span key={i}
      title={[label, code].filter(Boolean).join(" · ")} data-current={status==="done"} data-issue={status==="issue"}>
      <i>{status==="done" ? <Check size={14} aria-label="Confirmado"/> :
        status==="issue" ? <TriangleAlert size={13} aria-label="Atenção"/> : <Clock3 size={13} aria-label="Pendente"/>}</i>
      {shortLabels.get(label) ?? label}
    </span>)}
  </div>;
}

export function Purchase({ order, canReorder, insert, reorder, details }: {
  order: ShopOrderCard;
  canReorder: boolean;
  insert?: (draft: ShopDraft) => void;
  reorder: (item: ShopOrderCard["items"][number]) => void;
  details: () => void;
}) {
  const tracking = trackingDraft(order);
  const codes = trackingLinks(order).flatMap(t=>t.code ? [t.code] : []);
  const access = order.digital && httpsUrl(order.accessUrl ?? null);
  const amount = orderAmount(order.amount, order.currency);
  return <article className={styles.purchase}>
    <div className={styles.line}>
      <h3>{order.digital ? "Compra digital " : "Pedido "}{order.number}</h3>
      {state(order) && <span className={styles.badge} data-neutral={state(order) !== "Entregue" && !access}>{state(order)}</span>}
    </div>
    <div className={styles.line}>
      <span className={styles.muted}>{order.platform} · {order.store}</span>
      {amount && <b>{amount}</b>}
    </div>
    {order.items.slice(0, 3).map((item, index) => <div key={index} className={styles.line}>
      <b>{item.quantity} × {item.name}</b>
      {canReorder && <button type="button" className={styles.link} onClick={() => reorder(item)}
        aria-label={(item.itemId ? "Inserir link de recompra · " : "Buscar para recompra · ") + item.name}>
        <Repeat2 size={14}/>{item.itemId ? "Inserir link de recompra" : "Buscar para recompra"}</button>}
    </div>)}
    {order.items.length > 3 && <small>+{order.items.length - 3} outros itens</small>}
    <Progress order={order}/>
    {order.payment && (order.payment !== "Pago" || !deliveryTimeline(order).length) && <small>Pagamento · {order.payment}</small>}
    {order.subscription && <small>Assinatura · {order.subscription}</small>}
    {tracking && <div className={styles.line}>
      <small>{codes.length ? "Rastreio · " + codes.join(", ") : "Histórico de entrega"}</small>
      {insert && <Button type="button" size="sm" onClick={() => insert(tracking)}><Link2 size={15}/>Inserir rastreio</Button>}
    </div>}
    <div className={styles.line}>
      <small>{orderDate(order.placedAt)}</small>
      {access && insert && <Button type="button" variant="outline" size="sm"
        onClick={() => insert(accessDraft(order.items[0]?.name ?? "seu produto", access))}>
        <BookOpen size={15}/>Orientar acesso</Button>}
      <button type="button" className={styles.link} onClick={details}>Ver detalhes<ChevronRight size={14}/></button>
    </div>
  </article>;
}
