"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  Check, ChevronDown, CreditCard, History, Link2, List, MessageCirclePlus, Pencil,
  Plus, RefreshCw, Repeat2, Search, ShoppingBag, Utensils, X,
} from "lucide-react";
import { CustomizeItem, Quantity } from "@/app/cardapio/[slug]/item";
import { foodDate, lowestPrice } from "@/app/cardapio/[slug]/portal";
import { Button } from "@/components/ui/button";
import { FoodError, foodKinds, foodStates, moneyFood, priceFoodCart, type Cart, type Product } from "@/lib/food";
import type { ConversationDto } from "@/lib/types";
import type { FoodDesk, FoodDeskView, FoodDraftInput } from "@/server/food/conversation";
import { menuDraft, type MenuInput } from "./food-draft";
import { draftTooLong, type ShopDraft, type ShopEditor } from "./shop-draft";
import { shopAction, useShopRequest } from "./shop-events";
import common from "./conversation-shop.module.css";
import s from "./conversation-food.module.css";

const tabs = [
  ["selection", "Lista", List], ["menu", "Link", Link2], ["cart", "Sacola", ShoppingBag],
] as const;
type Props = {
  endpoint: string; conversation: ConversationDto; editor?: ShopEditor; close: () => void; drawer: boolean;
  orderFocus?: { shopId: string; orderId?: string };
};
type OrderRow = FoodDeskView["orders"][number];

function Photo({ src }: { src?: string }) {
  const [failed, setFailed] = useState("");
  return <span className={s.photo} aria-hidden>
    {src && src !== failed ?
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} loading="lazy" alt="" referrerPolicy="no-referrer" onError={() => setFailed(src)}/> :
      <Utensils size={23}/>}
  </span>;
}

export function ConversationFood(props: Props) {
  const { orderFocus, endpoint } = props;
  return <FoodSession {...props} key={[endpoint, orderFocus?.shopId, orderFocus?.orderId].join(":")}/>;
}

function FoodSession(props: Props) {
  const [shop, setShop] = useState(props.orderFocus?.shopId ?? "");
  const [revision, setRevision] = useState(0);
  return <FoodRequest {...props} key={revision} shop={shop} changeShop={setShop}
    orderFocus={shop === props.orderFocus?.shopId ? props.orderFocus : undefined}
    refresh={() => setRevision(value => value + 1)}/>;
}

function FoodRequest(props: Props & { shop: string; changeShop: (id: string) => void; refresh: () => void }) {
  const { shop, changeShop, refresh } = props;
  const query = new URLSearchParams();
  if (shop) query.set("shop", shop);
  if (props.orderFocus?.orderId) query.set("order", props.orderFocus.orderId);
  const { data, error } = useShopRequest<FoodDesk>(props.endpoint + (shop ? "?" + query : ""));
  return <section className={common.panel}>
    <div className={common.heading}>
      <span><Utensils size={17} aria-hidden/></span>
      <h2>Cardápio</h2>
      <Button type="button" size="icon" variant="ghost" aria-label="Atualizar cardápio e pedidos"
        onClick={refresh}><RefreshCw size={15}/></Button>
      <Button type="button" size="icon" variant="ghost" aria-label="Fechar cardápio" onClick={props.close}><X size={17}/></Button>
    </div>
    {error ? <div role="alert" className={s.notice}>{error}
      <Button size="sm" variant="outline" onClick={() => shop ? changeShop("") : refresh()}>
        {shop ? "Voltar à primeira loja" : "Tentar novamente"}</Button></div>
      : !data ? <p className={s.notice} role="status">Carregando cardápio…</p>
      : !data.shop ? <p className={s.notice}>Nenhum cardápio publicado. <Link className={s.link} href="/cardapios">Abrir Cardápios e pedidos</Link></p>
      : <FoodPanel {...props} key={data.shop.id} data={data}/>}
  </section>;
}

function FoodPanel({ endpoint, conversation, editor, close, drawer, data, changeShop, orderFocus }: Props & {
  data: FoodDeskView; changeShop: (id: string) => void;
}) {
  const { menu, shop, shops, orders } = data;
  const [mode, setMode] = useState<MenuInput["mode"]>("selection");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [selection, setSelection] = useState<string[]>([]);
  const [cart, setCart] = useState<Cart>([]);
  const [edit, setEdit] = useState<{ product: Product; index?: number }>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [history, setHistory] = useState(!!orderFocus && data.history);
  const body = useRef<HTMLDivElement>(null);
  const focusedOrder = useRef<HTMLElement>(null);
  const active = useRef(false);
  const writing = !!editor && data.writable;
  const canInsert = writing && (conversation.windowOpen || !!conversation.humanWindow?.open);
  const isCart = mode === "cart";
  const categories = [...new Set(menu.map(item => item.category))];
  const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const results = menu.filter(item => (!category || category === item.category) &&
    normalize([item.name, item.description, item.category].join(" ")).includes(normalize(query.trim())));
  const count = cart.reduce((sum, row) => sum + row.qty, 0);
  const priced = priceFoodCart(cart, menu);
  const pending: MenuInput = mode === "cart" ? { shop: shop.id, mode, items: cart, expected: priced.subtotal }
    : mode === "selection" ? { shop: shop.id, mode, selection } : { shop: shop.id, mode };
  const unavailable = isCart && (shop.paused || (!shop.open && !shop.scheduled));
  const status = shop.paused ? "Pausado" : shop.open ? "Aberto" : shop.scheduled ? "Agendamento" : "Fechado";

  useEffect(() => {
    active.current = true;
    const target = focusedOrder.current;
    if (target && body.current) {
      target.focus({ preventScroll: true });
      body.current.scrollTop = target.getBoundingClientRect().top - body.current.getBoundingClientRect().top;
    }
    return () => { active.current = false; };
  }, []);
  function resetFeedback() { setError(""); setNotice(""); }
  function view(next: typeof mode) {
    setMode(next); setHistory(false); resetFeedback();
    if (body.current) body.current.scrollTop = 0;
  }
  function pick(product: Product) {
    resetFeedback();
    if (isCart) { setEdit({ product }); return; }
    if (selection.includes(product.id)) setSelection(selection.filter(id => id !== product.id));
    else if (selection.length < 30) setSelection([...selection, product.id]);
    else setError("Escolha até 30 opções por lista.");
  }
  function saveCart(next: Cart) {
    if (next.length > 30) throw new FoodError("A sacola aceita até 30 itens diferentes.");
    priceFoodCart(next, menu);
    setCart(next); setEdit(undefined); resetFeedback();
  }
  function changeQuantity(index: number, qty: number) {
    try { saveCart(cart.flatMap((row, i) => i !== index ? [row] : qty ? [{ ...row, qty }] : [])); }
    catch (failure) { if (failure instanceof FoodError) setError(failure.message); else throw failure; }
  }
  function repeat(items: Cart) {
    if (cart.length && !window.confirm("Substituir os itens que já estão na sacola?")) return;
    saveCart(items); view("cart");
    setNotice("Itens adicionados com preços atuais. Revise os adicionais e inclua novas observações, se necessário.");
  }
  async function prepare(input: FoodDraftInput) {
    if (!editor || !canInsert || busy) return;
    setBusy(true); resetFeedback();
    try {
      let draft: ShopDraft;
      if (input.mode === "status" || input.mode === "payment") draft = await shopAction<ShopDraft>(endpoint, input);
      else {
        const { url, selected } = await shopAction<{ url: string; selected?: typeof menu }>(endpoint, input);
        draft = menuDraft({ shop, menu: selected ?? menu }, input, url);
        if (draftTooLong(draft.text, conversation.channel)) {
          draft = { ...draft, text: draft.title + "\n" + draft.foodAction + "\n" + url };
        }
      }
      if (!active.current) return;
      if (!editor.insert.current) throw new Error("Abra o campo de resposta para incluir o rascunho.");
      const message = editor.insert.current(draft);
      if (message) setError(message);
      else if (drawer) close();
      else setNotice("Rascunho inserido. Confira a mensagem antes de enviar.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível preparar a resposta.");
    } finally { setBusy(false); }
  }
  return <>
    <div className={s.store}>
      {shops.length > 1 ? <select aria-label="Escolher loja" value={shop.id} disabled={busy}
        onChange={event => changeShop(event.target.value)}>
        {shops.map(item => <option value={item.id} key={item.id}>{item.name}</option>)}
      </select> : <strong>{shop.name}</strong>}
      <span className={s.state} data-open={shop.open}>{status}</span>
    </div>
    <div className={common.tabs} role="group" aria-label="Como compartilhar o cardápio">
      {tabs.map(([value, label, Icon]) => <button type="button" key={value}
        aria-pressed={!history && mode === value} disabled={busy} onClick={() => view(value)}>
        <Icon size={15} aria-hidden/>{label}{value === "cart" && count > 0 && <span>{count}</span>}
      </button>)}
    </div>
    <div ref={body} className={common.body}>
      {data.history && <button type="button" className={s.history} aria-expanded={history} disabled={busy}
        onClick={() => { resetFeedback(); setHistory(!history); }}>
        <History size={15} aria-hidden/>Pedidos do cliente <small>{orders.length}{data.moreOrders && "+"}</small>
        <ChevronDown size={14} aria-hidden/>
      </button>}
      {history ? <>
        {!orders.length && <p className={s.notice}>Nenhum pedido deste contato nesta loja.</p>}
        {orders.map(order => <article className={s.order} key={order.id}
          ref={orderFocus?.orderId === order.id ? focusedOrder : undefined}
          aria-current={orderFocus?.orderId === order.id ? "true" : undefined}
          aria-label={"Pedido #" + order.number} tabIndex={-1}>
          <div className={s.row}><strong>#{order.number} · {foodKinds[order.fulfillment]}</strong>
            <span className={s.state}>{foodStates[order.state]}</span></div>
          <small>{foodDate(order.at, shop.timezone)} · {order.payment}</small>
          {order.items.map((line, index) => <div key={index}>
            {line.qty}× {line.name}{line.size && " · " + line.size}
            {!!line.extras.length && <small>{line.extras.join(", ")}</small>}
          </div>)}
          <strong>Total {moneyFood(order.total)}</strong>
          {canInsert && <div className={s.actions}>
            <Button type="button" size="sm" variant="outline" disabled={busy}
              onClick={() => void prepare({ mode: "status", shop: shop.id, order: order.id })}>Inserir andamento</Button>
            {order.canPay && <Button type="button" size="sm" variant="outline" disabled={busy}
              onClick={() => void prepare({ mode: "payment", shop: shop.id, order: order.id })}>
              <CreditCard size={14}/>Inserir pagamento</Button>}
            <RepeatOrder order={order} repeat={repeat} disabled={busy || shop.paused}/>
          </div>}
        </article>)}
        {data.moreOrders && <Link className={s.link} href={"/cardapios?" + new URLSearchParams({
          guia: "pedidos", loja: shop.id, contato: conversation.contact.id,
        })}>Ver todos os pedidos</Link>}
      </> : mode === "menu" ? <div className={s.cover}>
        <Photo src={shop.cover || shop.logo}/>
        <strong>{shop.name}</strong>
        <p>O cliente escolhe os produtos e confirma o pedido no cardápio completo.</p>
        <small>O link acompanha a origem do pedido nesta conversa.</small>
      </div> : <>
        {isCart && !!cart.length && <section className={s.bag}>
          {priced.lines.map((line, index) => {
            const item = cart[index];
            const product = menu.find(entry => entry.id === item?.product);
            if (!product || !item) return null;
            return <div key={index}>
              <div className={s.row}><strong>{line.name}</strong><b>{moneyFood(line.cents * line.qty)}</b></div>
              <small>{[line.size, ...line.extras, line.note].filter(Boolean).join(" · ")}</small>
              <div className={s.row}>
                <button type="button" className={s.link} disabled={busy} onClick={() => setEdit({ product, index })}>
                  <Pencil size={13}/>Editar</button>
                <Quantity removable name={line.name} qty={line.qty} onChange={qty => changeQuantity(index, qty)}/>
              </div>
            </div>;
          })}
        </section>}
        <div className={s.controls}>
          <label><Search size={15}/><input type="search" aria-label="Buscar no cardápio" placeholder="Buscar item"
            value={query} onChange={event => setQuery(event.target.value)}/></label>
          <select value={category} onChange={event => setCategory(event.target.value)} aria-label="Filtrar categoria">
            <option value="">Todas as categorias</option>
            {categories.map(value => <option value={value} key={value}>{value}</option>)}
          </select>
        </div>
        {results.map(item => {
          const checked = !isCart && selection.includes(item.id);
          return <button className={s.product} type="button" key={item.id} disabled={busy}
            aria-label={(isCart ? "Adicionar " : checked ? "Desmarcar " : "Selecionar ") + item.name}
            aria-pressed={isCart ? undefined : checked} onClick={() => pick(item)}>
            <Photo src={item.photo}/>
            <span><strong>{item.name}</strong><small>{item.description || item.category}</small>
              <b>{(item.recipe.sizes.length || item.recipe.groups.length) ? "A partir de " : ""}{lowestPrice(item)}</b>
            </span>
            <i>{checked ? <Check size={15} aria-hidden/> : <Plus size={15} aria-hidden/>}</i>
          </button>;
        })}
        {!results.length && <p className={s.notice}>{menu.length ? "Nenhum item corresponde à busca." : "Nenhum item disponível nesta loja."}</p>}
      </>}
    </div>
    <footer className={s.footer}>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!canInsert ? <p>{writing ? "A janela para responder está fechada." : "Consulta em modo de leitura."}</p>
        : !history && <>
          <div className={s.row}>
            <strong>{isCart ? count + (count === 1 ? " item" : " itens") + " · " + moneyFood(priced.subtotal)
              : mode === "menu" ? "Cardápio completo" : selection.length + " de " + menu.length + " selecionados"}</strong>
            <small>Rascunho</small>
          </div>
          <Button type="button" disabled={busy || unavailable || !menu.length ||
            (isCart && !cart.length) || (mode === "selection" && !selection.length)}
            onClick={() => void prepare(pending)}><MessageCirclePlus size={15}/>
            {busy ? "Preparando…" : "Inserir " + (isCart ? "sacola" : mode === "menu" ? "link" : "lista") + " na resposta"}
          </Button>
          {unavailable ? <small>A loja não recebe pedidos agora.</small>
            : isCart && <small>O cliente confirma os itens e a entrega no cardápio.</small>}
        </>}
    </footer>
    {edit && <CustomizeItem product={edit.product} menu={menu} close={() => setEdit(undefined)}
      existing={edit.index !== undefined ? cart[edit.index] : undefined}
      save={item => saveCart(edit.index === undefined ? [...cart, item] : cart.map((row, i) => i === edit.index ? item : row))}/>}
  </>;
}

function RepeatOrder({ order, disabled, repeat }: { order: OrderRow; disabled: boolean; repeat: (items: Cart) => void }) {
  const items = order.repeat;
  if (!items) return order.source === "ifood" ? null : <small>Itens alterados ou indisponíveis para repetir.</small>;
  return <Button type="button" size="sm" variant="outline" disabled={disabled}
    onClick={() => repeat(items)}><Repeat2 size={14}/>Repetir pedido</Button>;
}
