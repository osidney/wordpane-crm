"use client";

import type { ReactNode } from "react";
import { ExternalLink, Package, Receipt, Truck } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import type { ShopOrderCard } from "@/lib/shop-orders";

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

function httpsUrl(value: string | null) {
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
  const products = order.items.map((item, index) => ({
    id: "item-" + index,
    label: order.digital ? "Produto" : "Item",
    value: item.quantity + " × " + item.name,
  }));
  const tracking = order.tracking.flatMap((entry, index) => fields([
    ["tracking-code-" + index, "Código de rastreio", entry.code],
    ["tracking-url-" + index, "Link de rastreio", httpsUrl(entry.url)],
  ]));
  return [
    { title: "Dados do pedido", icon: Receipt, fields: fields([
      ["placed", "Data", orderDate(order.placedAt)],
      ["status", "Situação", order.status],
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

export function orderDraft(order: ShopOrderCard, selection: string[]) {
  const lines = orderGroups(order).flatMap(group =>
    group.fields.filter(field => selection.includes(field.id)).map(field => field.label + ": " + field.value));
  return lines.length ? [
    (order.digital ? "Compra " : "Pedido ") + order.number + " · " + order.store,
    ...lines,
  ].join("\n") : "";
}

function DetailRow({ field, children, selected, onChange }: {
  field: Detail; children: ReactNode; selected: boolean; onChange?: () => void;
}) {
  const content = <span className="grid min-w-0 gap-0.5">
    <span className="text-xs text-text-2">{field.label}</span>
    <span className="break-words text-sm [overflow-wrap:anywhere]">{children}</span>
  </span>;
  return <li className="flex min-w-0 items-start justify-between gap-2 px-3 py-2">
    {onChange ? <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5">
      <input type="checkbox" checked={selected} onChange={onChange} className="mt-1 shrink-0 accent-primary"/>
      {content}
    </label> : content}
    {field.id.startsWith("tracking-url-") && <a href={field.value} target="_blank" rel="noopener noreferrer"
      aria-label="Abrir link de rastreio" title="Abrir link de rastreio"
      className={buttonVariants({ variant: "ghost", size: "icon", className: "size-8 shrink-0" })}>
      <ExternalLink size={14} aria-hidden/>
    </a>}
  </li>;
}

export function ShopOrderDetails({ order, selection, onSelect, draft }: {
  order: ShopOrderCard; selection: string[]; onSelect?: (id: string) => void; draft: string;
}) {
  const sourceUrl = httpsUrl(order.url);
  return <div className="grid min-w-0 gap-3">
    <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border bg-brand-tint p-3">
      <div className="min-w-0">
        <h3 className="break-words font-semibold [overflow-wrap:anywhere]">{order.digital ? "Compra" : "Pedido"} {order.number}</h3>
        <p className="mt-1 break-words text-sm text-text-2">{order.store} · {order.platform}</p>
      </div>
      {sourceUrl && <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline", size: "sm" })}>
        <ExternalLink size={14} aria-hidden/> Abrir na plataforma
      </a>}
    </div>
    {onSelect && <p className="text-sm text-text-2">Marque os dados que deseja inserir na resposta.</p>}
    {orderGroups(order).map(({ title, icon: Icon, fields }) => <section key={title} className="overflow-hidden rounded-xl border bg-card">
      <h4 className="flex items-center gap-2 border-b bg-subtle px-3 py-2.5 text-sm font-semibold">
        <Icon size={15} className="text-brand-text" aria-hidden/> {title}
      </h4>
      {fields.length ? <ul className="divide-y">{fields.map(field => <DetailRow key={field.id} field={field}
        selected={selection.includes(field.id)} onChange={onSelect && (() => onSelect(field.id))}>{field.value}</DetailRow>)}</ul>
        : <p className="px-3 py-2 text-sm text-text-2">Sem informações da plataforma.</p>}
    </section>)}
    {orderDate(order.syncedAt) && <p className="text-xs text-text-2">Sincronizado em {orderDate(order.syncedAt)}</p>}
    {draft && <details className="rounded-xl border bg-subtle p-3">
      <summary className="cursor-pointer text-sm font-medium">Prévia da mensagem</summary>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]">{draft}</p>
    </details>}
  </div>;
}
