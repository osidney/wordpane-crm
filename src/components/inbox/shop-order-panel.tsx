"use client";

import { PageControls } from "@/components/ui/page-controls";
import { ArrowLeft, ChevronLeft as PageLeft, ChevronRight as PageRight, Package, Search } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { formFieldClass } from "@/components/ui/form-field";
import type { Channel } from "@/lib/channels";
import type { ContactShopOrders, ShopOrderRef, ShopOrderQuery } from "@/lib/shop-orders";
import { customerOrderMessage, trackingMessage } from "@/lib/shop-delivery";
import { draftTooLong } from "./shop-draft";
import { orderAmount, orderDate, ShopOrderDetails } from "./shop-order-details";
import styles from "./shop-order-details.module.css";

const initialFilters: ShopOrderQuery = { query: "", kind: "all", page: 1 };
const orderKey = (order: ShopOrderRef) => order.connectionId + ":" + order.externalId;

export function OrdersDialog({ conversationId, channel, onDraft, close, initialOrder }: {
  conversationId: string; channel: Channel; onDraft?: (text: string) => void; close: () => void;
  initialOrder?: ShopOrderRef;
}) {
  const [filters, setFilters] = useState<ShopOrderQuery>(initialOrder
    ? { ...initialFilters, query: initialOrder.number, connection: initialOrder.connectionId } : initialFilters);
  const [data, setData] = useState<ContactShopOrders>();
  const [connectionOptions, setConnectionOptions] = useState<ContactShopOrders["connections"]>([]);
  const [linkableShops, setLinkableShops] = useState<ContactShopOrders["shops"]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [linkError, setLinkError] = useState("");
  const [linkNotice, setLinkNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  const [active, setActive] = useState<string | undefined>(initialOrder && orderKey(initialOrder));
  const [includeSummary, setIncludeSummary] = useState(true);
  const [view, setView] = useState<"direct" | "search" | "mobile">(initialOrder ? "direct" : "search");
  const focused = view !== "search";
  const detailVisibility = focused ? "" : styles.desktopOnly;
  const top = useRef<HTMLDivElement>(null);
  const endpoint = "/api/conversations/" + encodeURIComponent(conversationId) + "/shop-orders";

  useEffect(() => {
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      const query = new URLSearchParams({
        query: filters.query, kind: filters.kind, page: String(filters.page),
        ...(filters.connection ? { connection: filters.connection } : {}),
      });
      try {
        const response = await fetch(endpoint + "?" + query, { signal: abort.signal });
        if (!response.ok) throw new Error();
        const result = await response.json() as ContactShopOrders;
        if (abort.signal.aborted) return;
        setData(result);
        setConnectionOptions(result.connections);
        setLinkableShops(result.shops);
      } catch {
        if (!abort.signal.aborted) setError("Não foi possível consultar os pedidos.");
      } finally {
        if (!abort.signal.aborted) setLoading(false);
      }
    }, filters.query ? 220 : 0);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [endpoint, filters, reload]);

  function showResults(next: ShopOrderQuery) {
    setFilters(next);
    setError("");
    setLoading(true);
    setActive(undefined);
    setIncludeSummary(true);
  }

  async function link(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setSaving(true);
    setLinkError("");
    setLinkNotice("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(form))),
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        throw new Error(result?.error?.message ?? "Não foi possível vincular o pedido.");
      }
      form.reset();
      showResults(initialFilters);
      setReload(value => value + 1);
      setLinkNotice("Pedido vinculado a este contato.");
    } catch (failure) {
      setLinkError(failure instanceof Error ? failure.message : "Não foi possível vincular o pedido.");
    } finally {
      setSaving(false);
    }
  }

  const order = active ? data?.orders.find(item => orderKey(item) === active) : data?.orders[0];
  const canDraft = !!order && !!onDraft && !loading && !error;
  const tracking = canDraft && !order.digital ? trackingMessage(order) : "";
  const draft = canDraft ? customerOrderMessage(order, !tracking || includeSummary) : "";
  const exceedsLimit = draftTooLong(draft, channel);
  const returnToList = () => {
    setView("search");
    if (view === "direct") showResults(initialFilters);
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" }));
  };

  return <CrmDialog title="Pedidos do cliente" description={focused ? undefined : "Lojas integradas e produtos digitais"}
    icon={Package} wide={!focused} busy={saving} onClose={close} footer={<>
      {exceedsLimit && <p role="alert" className={"mr-auto text-sm text-danger-text " + detailVisibility}>
        {tracking && includeSummary && !draftTooLong(tracking, channel)
          ? "O resumo ultrapassa o limite do canal. Desmarque a opção para inserir apenas o rastreio."
          : "A mensagem ultrapassa o limite deste canal. Copie da prévia apenas o trecho desejado."}
      </p>}
      <div className="flex w-full min-w-0 justify-end gap-2">
        <Button type="button" variant="outline" onClick={close} disabled={saving}>Fechar</Button>
        {onDraft && draft && <Button type="button" disabled={exceedsLimit || saving}
          className={"max-sm:px-2 max-sm:text-xs " + detailVisibility} onClick={() => {
            close();
            onDraft(draft);
          }}>Adicionar à resposta</Button>}
      </div>
    </>}>
    <div ref={top} className="grid min-w-0 grid-cols-1 gap-3">
      {focused ? <Button type="button" size="sm" variant="outline" className="justify-self-start"
        onClick={returnToList}><ArrowLeft size={14} aria-hidden/>Todos os pedidos</Button> : <>
      <div className="grid min-w-0 grid-cols-1 gap-2 rounded-xl border bg-subtle p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <label className="grid min-w-0 gap-1.5 text-sm font-medium">Buscar pedidos
          <span className="relative">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-2" aria-hidden/>
            <input className={formFieldClass + " w-full pl-9"} type="search" value={filters.query} maxLength={160}
              data-dialog-autofocus placeholder="Número, produto ou rastreio"
              onChange={event => showResults({ ...filters, query: event.target.value, page: 1 })}/>
          </span>
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-medium">Tipo
          <select className={formFieldClass + " w-full"} value={filters.kind}
            onChange={event => showResults({ ...filters, kind: event.target.value as ShopOrderQuery["kind"], page: 1 })}>
            <option value="all">Todos os tipos</option>
            <option value="store">Pedidos de loja</option>
            <option value="digital">Produtos digitais</option>
          </select>
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm font-medium">Loja ou plataforma
          <select className={formFieldClass + " w-full"} value={filters.connection ?? ""}
            onChange={event => showResults({ ...filters, connection: event.target.value || undefined, page: 1 })}>
            <option value="">Todas as conexões</option>
            {connectionOptions.map(connection => <option key={connection.id} value={connection.id}>{connection.name} · {connection.platform}</option>)}
          </select>
        </label>
      </div>
      {!!linkableShops.length && <details className="rounded-xl border bg-card p-3">
        <summary className="cursor-pointer text-sm font-medium">Vincular pedido pelo número</summary>
        <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={link}>
          <label className="grid min-w-0 flex-1 basis-44 gap-1 text-sm">Loja<select name="shop" className={formFieldClass} required>
            {linkableShops.map(shop => <option value={shop.id} key={shop.id}>{shop.name}</option>)}
          </select></label>
          <label className="grid min-w-0 flex-1 basis-36 gap-1 text-sm">Número do pedido<input name="number" className={formFieldClass} required maxLength={160}/></label>
          <Button disabled={saving}>{saving ? "Vinculando…" : "Confirmar vínculo"}</Button>
        </form>
        {linkError && <p role="alert" className="mt-2 text-sm text-danger-text">{linkError}</p>}
      </details>}
      {linkNotice && <p role="status" className="text-sm text-brand-text">{linkNotice}</p>}
      </>}
      {loading ? <p role="status" className="rounded-xl border bg-subtle p-4 text-sm text-text-2">Consultando pedidos…</p> :
        error ? <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-3">
          <span className="text-sm text-danger-text">{error}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => { setError(""); setLoading(true); setReload(value => value + 1); }}>Tentar novamente</Button>
        </div> :
        <div className={focused ? "min-w-0" : "grid min-w-0 grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]"}>
          {!focused && <div className="grid min-w-0 grid-cols-1 self-start overflow-hidden rounded-xl border bg-card">
            <div className="flex items-center justify-between gap-2 border-b bg-subtle px-3 py-2.5">
              <h3 className="text-sm font-semibold">Pedidos encontrados</h3>
            </div>
            <ul aria-label="Resultados dos pedidos" className="max-h-56 divide-y overflow-y-auto overscroll-contain md:max-h-[55vh]">
              {data?.orders.map(item => <li key={orderKey(item)}>
                <button type="button" aria-pressed={order === item} onClick={() => {
                  setActive(orderKey(item));
                  if (order !== item) setIncludeSummary(true);
                  if (!window.matchMedia("(min-width: 768px)").matches) {
                    setView("mobile");
                    requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" }));
                  }
                }} className="grid w-full min-w-0 grid-cols-1 gap-1 px-3 py-3 text-left hover:bg-subtle focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary aria-pressed:bg-brand-tint">
                  <span className="flex flex-wrap items-start justify-between gap-1 text-sm">
                    <strong className="break-words [overflow-wrap:anywhere]">{item.digital ? "Compra" : "Pedido"} {item.number}</strong>
                    <span className="tabular-nums">{orderAmount(item.amount, item.currency)}</span>
                  </span>
                  <span className="break-words text-xs text-text-2">{item.store} · {item.platform}</span>
                  {(item.status || orderDate(item.placedAt)) && <span className="break-words text-xs text-text-2">{[item.status, orderDate(item.placedAt)].filter(Boolean).join(" · ")}</span>}
                </button>
              </li>)}
            </ul>
            {!data?.orders.length && <p className="p-3 text-sm text-text-2">{filters.query || filters.connection || filters.kind !== "all"
              ? "Nenhum pedido corresponde aos filtros." : "Nenhum pedido vinculado a este contato."}</p>}
            {(filters.page > 1 || data?.hasMore) && <div className="flex items-center justify-between gap-2 border-t p-2">
              <PageControls page={filters.page}
                previous={<Button type="button" variant="outline" size="sm" disabled={filters.page <= 1}
                onClick={() => showResults({ ...filters, page: filters.page - 1 })}><PageLeft aria-hidden/><span>Anterior</span></Button>}
                next={<Button type="button" variant="outline" size="sm" disabled={!data?.hasMore}
                onClick={() => showResults({ ...filters, page: filters.page + 1 })}><span>Próxima</span><PageRight aria-hidden/></Button>} />
            </div>}
          </div>}
          {focused && !order && <p role="status" className="p-3 text-sm text-text-2">Este pedido não está disponível. Consulte a lista de pedidos.</p>}
          {order && <div className={"min-w-0 " + detailVisibility}>
            <ShopOrderDetails key={orderKey(order)} order={order} draft={draft}
              includeSummary={includeSummary} setIncludeSummary={tracking ? setIncludeSummary : undefined}/>
          </div>}
        </div>}
    </div>
  </CrmDialog>;
}
