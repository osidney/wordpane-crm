"use client";

import Link from "next/link";
import { createRef, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight, ChevronLeft, ChevronRight, GraduationCap, Package, RefreshCw, Search,
  ShieldCheck, ShoppingBag, Star, Store, TrendingUp, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageControls } from "@/components/ui/page-controls";
import type { CatalogRow, ShopCatalogView } from "@/lib/shop-assistance";
import type { ContactShopOrders, ShopOrderRef, ShopOrderSummary } from "@/lib/shop-orders";
import type { ConversationDto } from "@/lib/types";
import { primerNombre } from "@/lib/respuestas-rapidas";
import { groupProducts, productDraft, readShopDraft, saveShopDraft, type DraftProduct, type ShopDraft, type ShopEditor } from "./shop-draft";
import { InboxWorkspace } from "./inbox-view";
import { ShopDeal, shopAction, useShopRequest } from "./shop-events";
import { ConversationFood } from "./conversation-food";
import { ProductCard } from "./shop-products";
import type { FoodOrderList, FoodOrderSummary } from "@/server/food/conversation";
import { CurrentOrder, FoodHistoryRows, PurchaseHistory } from "./conversation-orders";
import { Purchase } from "./shop-purchases";
import { OrdersDialog } from "./shop-order-panel";
import { orderDate } from "./shop-order-details";
import { formatTime } from "./helpers";
import styles from "./conversation-shop.module.css";

const tabs = [
  ["orders", "Pedidos", Package],
  ["store", "Produtos", ShoppingBag],
  ["digital", "Digitais", GraduationCap],
] as const;
type Tab = typeof tabs[number][0];
type Focus = { order?: ShopOrderRef; meal?: { shopId: string; orderId?: string } };
type Sort = "all" | "favorites" | "popular";
const settings = "/settings/modules/shop_orders?guia=catalogo";

export function useConversationShop(conversation: ConversationDto | null, canOperate: boolean, wide: boolean,
  onLinked: (leadId: string) => void, requested: string | null, { shopOrders, food, foodHistory, foodWrite }: { shopOrders: boolean; food: boolean; foodHistory: boolean; foodWrite: boolean }) {
  const id = conversation?.id;
  const { userKey } = useContext(InboxWorkspace);
  const draftKey = "shop." + userKey + "." + id;
  const endpoint = "/api/conversations/" + encodeURIComponent(id ?? "") + "/";
  const [panel, setPanel] = useState<Focus & { id: string; tab: Tab | "food"; nonce: number; source?: string }>();
  const [sent, setSent] = useState<{ id: string; shareId: string }>();
  const [selections, setSelections] = useState<Record<string, ShopDraft | undefined>>({});
  // A preparação de um produto pode terminar depois de uma troca de conversa.
  const insert = useMemo(() => id ? createRef<(draft: ShopDraft) => string | null>() : null, [id]);
  const stored = useMemo(() => id && userKey && canOperate ? readShopDraft(draftKey, id) : undefined, [id, draftKey, userKey, canOperate]);
  const store = useShopRequest<ShopOrderSummary>(id && shopOrders ? endpoint + "shop-orders?view=summary" : null, 140, undefined, 60_000);
  const meals = useShopRequest<FoodOrderList>(id && food && foodHistory ? endpoint + "food?view=orders" : null, 140, undefined, 60_000);
  const open = !!id && panel?.id === id && (panel.tab === "food" ? food : shopOrders);
  const orders = useShopRequest<ContactShopOrders>(open && panel.tab !== "food" ? endpoint + "shop-orders" : null);
  const drawer = open && !wide;
  const receipt = id && sent?.id === id ? sent.shareId : undefined;
  const confirmed = useShopRequest<ShopCatalogView>(receipt ? endpoint + "shop-catalog" : null, 0, receipt);
  const close = () => {
    if (open && panel.tab === "food") meals.refresh();
    else if (open) store.refresh();
    setPanel(undefined);
  };
  useEffect(() => {
    setPanel(previous => previous?.id === id ? previous : undefined);
  }, [id]);
  const opened = useRef<string | null>(null);
  useEffect(() => {
    if (!requested || !id || opened.current === requested) return;
    opened.current = requested;
    setPanel({ id, tab: "store", nonce: Date.now(), source: requested === "1" ? undefined : requested });
  }, [requested, id]);
  useEffect(() => {
    if (!open) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector('dialog[open], [role="menu"]')) return;
      event.preventDefault();
      setPanel(undefined);
    };
    window.addEventListener("keydown", escape, true);
    return () => window.removeEventListener("keydown", escape, true);
  }, [open]);

  const show = (tab: Tab | "food", focus?: Focus) => {
    if (!id) return;
    setPanel({ id, tab, nonce: Date.now(), ...focus });
    if (tab === "orders") {
      if (open && panel.tab !== "food") orders.refresh();
      meals.refresh();
    }
  };
  const openFood = (order: FoodOrderSummary) =>
    show("food", { meal: { shopId: order.shopId, orderId: order.id } });
  const openStore = shopOrders && !store.unavailable ? () => show("orders") : undefined;
  const firstMeal = meals.data?.orders[0];
  const share = foodWrite && firstMeal && (!openStore || store.data?.count === 0)
    ? () => show("food", { meal: { shopId: firstMeal.shopId } }) : openStore;
  const editor: ShopEditor | undefined = id && insert && canOperate ? {
    open: shopOrders ? () => show("store") : undefined,
    openFood: food && foodWrite ? () => show("food") : undefined,
    insert, selection: Object.hasOwn(selections, draftKey) ? selections[draftKey] : stored,
    select: value => {
      if (userKey) saveShopDraft(draftKey, value);
      setSelections(previous => ({ ...previous, [draftKey]: value }));
    },
  } : undefined;
  const linked = (leadId: string) => {
    onLinked(leadId);
    confirmed.refresh();
  };
  return {
    open, drawer, close, editor, setSent,
    food: open && panel.tab === "food",
    share: canOperate ? share : undefined,
    indicator: id && <CurrentOrder store={store.data} food={meals.data} openFood={openFood}
      openStore={order => show("orders", { order })}/>,
    purchases: id && <PurchaseHistory store={store.data} food={meals.data} openStore={openStore}
      openFood={openFood} retryFood={meals.error ? meals.refresh : undefined}/>,
    panel: open && conversation && (panel.tab === "food" ?
      <ConversationFood key={id + ":" + panel.nonce} orderFocus={panel.meal} endpoint={endpoint + "food"} conversation={conversation}
        editor={editor} close={close} drawer={drawer}/> :
      <ConversationShop key={id + ":" + panel.nonce}
      initial={panel.tab} initialOrder={panel.order}
      foodOrders={<FoodHistoryRows food={meals.data} openFood={openFood}/>}
      endpoint={endpoint + "shop-catalog"} conversation={conversation}
      editor={editor} orders={orders} close={close} drawer={drawer} onLinked={linked}
      receipt={receipt} source={panel.source}/>),
    followUp: receipt && canOperate && confirmed.data?.lastShare?.id === receipt &&
      <ShopDeal key={receipt} data={confirmed.data} endpoint={endpoint + "shop-catalog"}
        dismiss={() => setSent(undefined)} onLinked={linked}/>,
  };
}

function ConversationShop({ initial, initialOrder, foodOrders, endpoint, conversation, editor, orders, close, drawer, onLinked, receipt, source }: {
  initial: Tab;
  initialOrder?: ShopOrderRef;
  foodOrders: React.ReactNode;
  endpoint: string;
  conversation: ConversationDto;
  editor?: ShopEditor;
  orders: ReturnType<typeof useShopRequest<ContactShopOrders>>;
  close: () => void;
  drawer: boolean;
  onLinked: (leadId: string) => void;
  receipt?: string;
  source?: string;
}) {
  const [tab, setTab] = useState(initial);
  const [query, setQuery] = useState("");
  const [connection, setConnection] = useState("");
  const [sort, setSort] = useState<Sort>("all");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState<ShopOrderRef | "all" | undefined>(initialOrder);
  const [stores, setStores] = useState<ShopCatalogView["connections"]>([]);
  const search = useRef<HTMLInputElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const mounted = useRef(false);
  const visibleStores = stores.filter(store => store.digital === (tab === "digital"));
  const platforms = visibleStores.filter((store, index) =>
    visibleStores.findIndex(other => other.provider === store.provider) === index &&
    visibleStores.some(other => other.provider === store.provider && other.id !== store.id));
  const provider = connection.startsWith("provider:") ? connection.slice(9) : "";
  const filters = new URLSearchParams({
    kind: tab === "digital" ? "digital" : "store", query, sort, page: String(page),
    ...(provider ? { provider } : connection ? { connection } : {}),
  });
  const catalog = useShopRequest<ShopCatalogView>(endpoint + "?" + filters, query ? 220 : 0, receipt);
  const { data } = catalog;
  const purchases = tab === "orders";
  const result = purchases ? orders : catalog;
  const canInsert = !!editor && (conversation.windowOpen || Boolean(conversation.humanWindow?.open));
  const customer = primerNombre(conversation.contact.name) || "Cliente";
  const groups = groupProducts(data?.items ?? []);
  const count = purchases ? orders.data?.orders.length : groups.length;
  const synced = (purchases ? orders.data?.orders : data?.items)?.map(item => item.syncedAt);
  const lastSync = synced?.length && synced.every(date => date === synced[0]) ? synced[0] : null;
  const syncDate = orderDate(lastSync);

  useEffect(() => {
    mounted.current = true;
    if (!drawer) search.current?.focus({ preventScroll: true });
    return () => { mounted.current = false; };
  }, [drawer]);
  useEffect(() => { if (data) setStores(data.connections); }, [data]);
  const applied = useRef(false);
  useEffect(() => {
    if (!source || applied.current || !data) return;
    applied.current = true;
    const store = data.connections.find(item => item.id === source);
    if (store) {
      setTab(store.digital ? "digital" : "store");
      setConnection(store.id);
    }
  }, [data, source]);
  useEffect(() => { if (body.current) body.current.scrollTop = 0; }, [tab, query, connection, sort, page]);

  function view(next: Tab, source = "", term = "") {
    setTab(next);
    setConnection(source);
    setQuery(term.slice(0, 160));
    setSort("all");
    setPage(1);
    setError("");
    if (next === "orders") orders.refresh();
  }

  function insert(value: ShopDraft) {
    if (!editor?.insert.current || !mounted.current) return;
    const message = editor.insert.current(value);
    setError(message ?? "");
    if (!message && drawer) close();
  }

  async function update(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : "Tente novamente."); }
    finally { setBusy(false); }
  }

  const prepare = (item: DraftProduct) => update(async () => {
    const link = await shopAction<{ url: string; shareId: string }>(endpoint, { action: "prepare", itemId: item.id });
    insert(productDraft(item, link));
  });
  const favorite = (item: CatalogRow) => update(async () => {
    await shopAction(endpoint, { action: "favorite", itemId: item.id, favorite: !item.favorite });
    catalog.refresh();
  });

  return <div className={styles.panel}>
    <div className={styles.heading}>
      <span><ShoppingBag size={17} aria-hidden/></span>
      <h2>Loja na conversa</h2>
      <Button variant="ghost" type="button" size="icon" aria-label="Atualizar dados da loja" className={styles.refresh}
        title={syncDate ? "Dados sincronizados em " + syncDate : "Atualizar dados da loja"}
        onClick={() => { orders.refresh(); catalog.refresh(); }}>
        <RefreshCw size={15}/>{syncDate && lastSync && <span>{formatTime(lastSync)}</span>}
      </Button>
      <Button variant="ghost" type="button" size="icon" aria-label="Fechar loja e voltar à conversa" onClick={close}><X size={17}/></Button>
    </div>
    <div role="group" aria-label="Seções da loja" className={styles.tabs}>
      {tabs.map(([key, name, Icon]) => <button type="button" key={key} aria-pressed={tab === key}
        onClick={() => view(key)} disabled={busy}>
        <Icon size={15} aria-hidden/>{name}
        {key === "orders" && !!orders.data?.orders.length && <span>{orders.data.orders.length}{orders.data.hasMore && "+"}</span>}
      </button>)}
    </div>
    {!purchases && <div className={styles.controls}>
      <label><Search size={15}/><input type="search" value={query} maxLength={160} ref={search}
        placeholder={tab === "digital" ? "Produto ou oferta" : "Produto ou SKU"} aria-label="Buscar por produto, SKU ou plataforma"
        onChange={event => { setQuery(event.target.value); setPage(1); }}/></label>
      <label><Store size={15}/><select aria-label="Filtrar loja" value={connection}
        onChange={event => { setConnection(event.target.value); setPage(1); }}>
        <option value="">Todas as lojas</option>
        {platforms.length > 0 && <optgroup label="Plataforma">
          {platforms.map(store => <option key={store.provider} value={"provider:" + store.provider}>{store.platform}</option>)}
        </optgroup>}
        {visibleStores.map(store =>
          <option value={store.id} key={store.id}>{store.platform} · {store.name}</option>)}
      </select></label>
      <div role="group" aria-label="Filtrar produtos" className={styles.sort}>
        {([["all", "Todos", null], ["favorites", "Favoritos", Star], ["popular", "Mais enviados", TrendingUp]] as const)
          .map(([key, label, Icon]) => <button key={key} type="button" aria-pressed={sort === key}
            title={key === "popular" ? "Mais enviados nos últimos 90 dias" : undefined}
            onClick={() => { setSort(key); setPage(1); }}>{Icon && <Icon size={13} aria-hidden/>}{label}</button>)}
      </div>
    </div>}
    {purchases && <div className={styles.orderBar}><button type="button" className={styles.link} onClick={() => setDetails("all")}>
      <Search size={14}/>Buscar pedidos{orders.data?.shops.length ? " ou vincular pelo número" : ""}
    </button></div>}
    {!canInsert && <p className={styles.note}>{editor ? "Janela de resposta fechada. Você pode consultar a loja." : "Acesso somente para consulta."}</p>}
    {error && <p role="alert" className={styles.error}>{error}</p>}
    <div ref={body} className={styles.body}>
      {purchases && foodOrders}
      {result.error ? <div className={styles.empty} role="alert">{result.error}
        <Button type="button" size="sm" variant="outline" onClick={result.refresh}>Tentar novamente</Button>
      </div> : !result.data ? <p className={styles.empty} role="status">Consultando loja…</p> :
        !count ? <div className={styles.empty} role="status"><Package size={22}/>
          <b>{purchases ? "Nenhum pedido vinculado a este contato." : sort === "favorites" ? "Nenhum favorito encontrado."
            : tab === "digital" ? "Nenhuma oferta encontrada." : "Nenhum produto encontrado."}</b>
          {!purchases && !visibleStores.length && !query && !connection && sort === "all" && (
            <span className="max-w-64 text-xs leading-relaxed">
              {data?.canManage
                ? (tab === "digital" ? "Em Gerenciar lojas, conecte a conta do produtor e ative as ofertas da Hotmart." : "Em Gerenciar lojas, escolha uma conexão e ative o catálogo para esta equipe.")
                : "Peça a um administrador para conferir a conexão e a última sincronização."}
            </span>
          )}
          {!purchases && (query || connection || sort !== "all" || page > 1) && <button type="button" className={styles.link}
            onClick={() => view(tab)}>Limpar filtros</button>}
        </div> : purchases ? <>
          {orders.data?.orders.map(order => <Purchase order={order} key={order.connectionId + ":" + order.externalId}
            insert={canInsert ? insert : undefined} details={() => setDetails(order)}
            canReorder={canInsert && !busy && !order.digital && !!data?.connections.some(store => store.id === order.connectionId)}
            reorder={item => item.itemId
              ? prepare({ id: item.itemId, title: item.name, variant: null, price: null, currency: null, imageUrl: null })
              : view("store", order.connectionId, item.name)}/>)}
          {orders.data?.hasMore && <Button variant="outline" type="button" className="my-2 w-full"
            onClick={() => setDetails("all")}>Ver todos os pedidos</Button>}
        </> : <>
          {groups.map(([key, rows]) => <ProductCard key={key} rows={rows} customer={customer}
            activeId={editor?.selection?.itemId} busy={busy} canOperate={!!editor} canInsert={canInsert}
            favorite={favorite} prepare={prepare} insert={insert} orders={() => view("orders")}/>)}
          {tab === "digital" && <p className={styles.note}><ShieldCheck size={15}/>O cliente acessa a área de compras com a própria conta.</p>}
        </>}
      {!purchases && (page > 1 || data?.hasMore) && <PageControls page={page} label="Páginas do catálogo"
        previous={<button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft/><span>Anterior</span></button>}
        next={<button type="button" disabled={!data?.hasMore} onClick={() => setPage(page + 1)}><span>Próxima</span><ChevronRight/></button>}/>}
    </div>
    {editor && data?.lastShare && (drawer || data.lastShare.id !== receipt) && <ShopDeal key={data.lastShare.id}
      data={data} endpoint={endpoint} onLinked={leadId => { onLinked(leadId); catalog.refresh(); }}/>}
    <footer className={styles.foot}>
      <span><Package size={14}/>{purchases ? "Compras de " + customer : count + (count === 1 ? " produto" : " produtos") + (data?.hasMore ? " nesta página" : "")}</span>
      {data?.canManage && <Link href={settings + "&" + new URLSearchParams({ conversation: conversation.id,
        ...(connection && !provider ? { connection } : {}) })} className={styles.link}>Gerenciar lojas<ArrowRight size={14}/></Link>}
    </footer>
    {details && <OrdersDialog channel={conversation.channel} conversationId={conversation.id} initialOrder={details === "all" ? undefined : details}
      close={() => { setDetails(undefined); orders.refresh(); }}
      onDraft={canInsert ? text => insert({ title: text.split("\n")[0] ?? "Pedido", text }) : undefined}/>}
  </div>;
}
