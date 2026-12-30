"use client";

import { Check, ChevronDown, Clock3, ExternalLink, KeyRound, MessageSquareText, Package, Receipt, Store, Truck, TriangleAlert } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { ShopCatalogLogo } from "@/components/ui/shop-catalog-logo";
import { shopCatalogProviders } from "@/lib/shop-catalog";
import { deliveryStatus, deliveryTimeline, trackingLinks } from "@/lib/shop-delivery";
import { allShopProviders, type ShopOrderCard } from "@/lib/shop-orders";
import styles from "./shop-order-details.module.css";

const date = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo",
});

export function orderDate(value: string | null | undefined) {
  const instant = value ? new Date(value) : null;
  return instant && Number.isFinite(instant.getTime()) ? date.format(instant) : null;
}

export function orderAmount(value: number | null, currency: string | null) {
  if (value === null || !currency) return null;
  try { return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(value); }
  catch { return null; }
}

export function httpsUrl(value: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

type Detail = { id: string; label: string; value: string };
type DetailGroup = { title: string; icon: typeof Package; fields: Detail[] };

function fields(entries: [string, string, string | null | undefined][]): Detail[] {
  return entries.flatMap(([id, label, value]) => value ? [{ id, label, value }] : []);
}

export function orderGroups(order: ShopOrderCard): DetailGroup[] {
  const status = order.status === order.payment ? deliveryStatus(order) : order.status;
  const products = order.items.map((item, index) => ({
    id: "item-" + index,
    label: order.digital ? "Produto" : "Item",
    value: item.quantity + " × " + item.name,
  }));
  const tracking = trackingLinks(order).flatMap((entry, index) => fields([
    ["tracking-code-" + index, "Código de rastreio", entry.code],
    ["tracking-url-" + index, "Link de rastreio", httpsUrl(entry.url)],
  ]));
  return [
    { title: "Dados do pedido", icon: Receipt, fields: fields([
      ["placed", "Data", orderDate(order.placedAt)],
      ["status", "Situação", status === order.payment ? null : status],
      ["payment", "Pagamento", order.payment],
      ["amount", "Valor total", orderAmount(order.amount, order.currency)],
    ]) },
    { title: order.digital ? "Produtos da compra" : "Itens do pedido", icon: Package, fields: products },
    order.digital ? { title: "Acesso e assinatura", icon: ExternalLink, fields: fields([
      ["access", "Acesso ao produto", order.access],
      ["subscription", "Assinatura", order.subscription],
      ["renewal", "Próxima renovação", orderDate(order.renewalAt)],
    ]) } : { title: "Entrega e rastreio", icon: Truck, fields: [
      ...fields([["shipping", "Entrega", order.shipping]]),
      ...tracking,
    ] },
  ];
}

function Facts({ fields }: { fields: Detail[] }) {
  return <dl className={styles.facts}>
    {fields.map(field => <div key={field.id}>
      <dt>{field.label}</dt>
      <dd data-positive={["Pago", "Liberado", "Entregue"].includes(field.value)}>{field.value}</dd>
    </div>)}
  </dl>;
}

function OrderDelivery({ order }: { order: ShopOrderCard }) {
  const steps = deliveryTimeline(order);
  const parcels = trackingLinks(order);
  return <section className={styles.section}>
    <h4><Truck size={16} aria-hidden/>Entrega e rastreio</h4>
    {steps.length > 0 && <ol className={styles.steps} aria-label="Histórico de entrega">
      {steps.map(({ label, state, at, code }, index) => {
        const timestamp = orderDate(at);
        return <li key={index} data-state={state}>
          <span className={styles.marker} aria-hidden>
            {state === "done" ? <Check size={13} strokeWidth={3}/> :
              state === "issue" ? <TriangleAlert size={13}/> : <Clock3 size={12}/>}
          </span>
          <span>
            {state !== "pending" && <span className="sr-only">{state === "done" ? "Confirmado" : "Atenção"} · </span>}
            {state === "pending" ? "Entrega pendente" : label}{code && <small> · {code}</small>}
          </span>
          {timestamp && at && <time dateTime={at}>{timestamp}</time>}
        </li>;
      })}
    </ol>}
    {!steps.length && <p className={styles.muted}>{order.shipping ?? "A loja ainda não informou as etapas da entrega."}</p>}
    {parcels.map(({ code, url: href }, i) => <div key={i} className={styles.parcel}>
      {code && <span><small>Código de rastreio</small><strong>{code}</strong></span>}
      {href && <a href={href} target="_blank" rel="noopener noreferrer">
        Rastrear entrega <ExternalLink size={13} aria-hidden/>
      </a>}
    </div>)}
  </section>;
}

export function ShopOrderDetails({ order, draft, includeSummary, setIncludeSummary }: {
  order: ShopOrderCard;
  draft: string;
  includeSummary: boolean;
  setIncludeSummary?: (value: boolean) => void;
}) {
  const sourceUrl = httpsUrl(order.url);
  const provider = shopCatalogProviders.find(id => allShopProviders[id].name === order.platform);
  const [details, products, access] = orderGroups(order);
  const amount = orderAmount(order.amount, order.currency);
  const synced = orderDate(order.syncedAt);
  const facts = details?.fields.filter(field => field.id !== "amount") ?? [];

  return <div className={styles.record}>
    <article className={styles.receipt}>
      <div className={styles.header}>
        <span className={styles.logo}>{provider ? <ShopCatalogLogo provider={provider}/> : <Store size={18} aria-hidden/>}</span>
        <div>
          <h3>{order.digital ? "Compra" : "Pedido"} {order.number}</h3>
          <small>{order.store} · {order.platform}</small>
        </div>
        {amount && <span className={styles.amount}><small>Valor total</small><strong>{amount}</strong></span>}
        {sourceUrl && <a href={sourceUrl} target="_blank" rel="noopener noreferrer"
          title="Abrir na plataforma" aria-label="Abrir na plataforma"
          className={buttonVariants({ variant: "outline", size: "icon", className: "size-8 shrink-0" })}>
          <ExternalLink size={14} aria-hidden/>
        </a>}
      </div>
      {!!facts.length && <div className={styles.section}><Facts fields={facts}/></div>}
      <section className={styles.section}>
        <h4><Package size={16} aria-hidden/>{products?.title}</h4>
        {order.items.length ? <ul className={styles.products}>
          {order.items.map((item, index) => <li key={index}>
            <span>{item.quantity} ×</span>{item.name}
          </li>)}
        </ul> : <p className={styles.muted}>A plataforma não informou os itens.</p>}
      </section>
      {order.digital ? <section className={styles.section}>
        <h4><KeyRound size={16} aria-hidden/>Acesso e assinatura</h4>
        {access?.fields.length ? <Facts fields={access.fields}/> :
          <p className={styles.muted}>A plataforma não informou os dados de acesso.</p>}
      </section> : <OrderDelivery order={order}/>}
    </article>
    {synced && <small className={styles.synced}><Clock3 size={13} aria-hidden/>Sincronizado em {synced}</small>}
    {draft && <div className={styles.reply}>
      {setIncludeSummary && <label>
        <input type="checkbox" checked={includeSummary} onChange={e => setIncludeSummary(e.target.checked)}/>
        Incluir resumo do pedido
      </label>}
      <details>
        <summary><MessageSquareText size={15} aria-hidden/>
          Prévia da mensagem
          <ChevronDown size={15} aria-hidden/>
        </summary>
        <p>{draft}</p>
      </details>
      <small aria-live="polite">{setIncludeSummary
        ? includeSummary ? "Resumo e rastreio" : "Somente rastreio"
        : order.digital ? "Resumo da compra" : "Resumo do pedido"} · Revise na conversa antes de enviar.</small>
    </div>}
  </div>;
}
