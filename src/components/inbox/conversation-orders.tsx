import { ChevronDown, ChevronRight, Package, ShoppingBag, Utensils } from "lucide-react";
import type { ShopOrderSummary } from "@/lib/shop-orders";
import type { FoodOrderList, FoodOrderSummary } from "@/server/food/conversation";
import { orderDate } from "./shop-order-details";
import s from "./conversation-orders.module.css";

type StoreOrder = NonNullable<ShopOrderSummary["active"]>;
type FoodHistory = {
  food?: FoodOrderList;
  openFood: (order: FoodOrderSummary) => void;
};
type History = FoodHistory & {
  store?: ShopOrderSummary;
  openStore?: () => void;
  retryFood?: () => void;
};
const numberLabel = (number: string) => "#" + number.replace(/^#+/, "");

export function CurrentOrder({ store, food, openStore, openFood }: FoodHistory & {
  store?: ShopOrderSummary;
  openStore: (order: StoreOrder) => void;
}) {
  const item = store?.active;
  const meal = food?.active;
  const order = meal && (!item || !item.placedAt || Date.parse(meal.at) > Date.parse(item.placedAt)) ? meal : item;
  if (!order) return null;
  const detail = numberLabel(order.number) + " · " + order.label;
  const label = "Pedido " + detail;
  const show = () => "shopId" in order ? openFood(order) : openStore(order);
  return <button type="button" className={s.current} title={label} aria-label={"Ver " + label}
    onClick={show} aria-controls="conversation-details">
    <Package size={14} aria-hidden/><span><span className={s.prefix}>Pedido </span>{detail}</span><ChevronRight size={13} aria-hidden/>
  </button>;
}

export function FoodHistoryRows({ food, openFood }: FoodHistory) {
  if (!food?.orders.length) return null;
  return <details className={s.history}>
    <summary>
      <Utensils size={15} aria-hidden/>Pedidos do cardápio
      <span className={s.count}>{food.count}</span><ChevronDown size={15} aria-hidden/>
    </summary>
    {food.orders.map(order => <button key={order.id} type="button" onClick={() => openFood(order)}>
      <span>
        Pedido {numberLabel(order.number)} · {order.label}
        <small>{order.shopName} · {orderDate(order.at)}</small>
      </span>
      <ChevronRight size={15} aria-hidden/>
    </button>)}
    {food.count > food.orders.length && <small>Os {food.orders.length} mais recentes. Abra um pedido para ver o histórico da loja.</small>}
  </details>;
}

export function PurchaseHistory({ store, openStore, retryFood, ...meals }: History) {
  if (!openStore && !meals.food && !retryFood) return null;
  return <div role="group" aria-label="Pedidos e compras" className={s.purchases}>
    {openStore && <button type="button" className={s.store} onClick={openStore}>
      <ShoppingBag size={16} aria-hidden/>
      <span>Pedidos e compras<small>Lojas e produtos digitais</small></span>
      {store && <span className={s.count}>{store.count}</span>}
      <ChevronRight size={15} aria-hidden/>
    </button>}
    <FoodHistoryRows {...meals}/>
    {meals.food?.count === 0 && !openStore && <p>Nenhum pedido do cardápio para este contato.</p>}
    {retryFood && <button type="button" className={s.store} onClick={retryFood}>Tentar consultar o cardápio novamente</button>}
  </div>;
}
