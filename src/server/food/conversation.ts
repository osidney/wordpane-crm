import { z } from "zod";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import {
  cartSchema, FoodError, foodKinds, foodStates, moneyFood, payStates, priceFoodCart,
  type Cart, type FoodLine, type Product,
} from "@/lib/food";
import { isUazGroup } from "@/lib/uaz-account";
import { canReadContact, canReadConversation } from "@/server/access/scope";
import { verticalActive } from "@/server/verticals/access";
import { createFoodShare } from "./cart";
import {
  accepting, foodCatalog, foodShops, orderEvents, orderPageSize, staffOrderDetail, staffOrders,
  type Order, type Shop,
} from "./service";

export const foodDraftSchema = z.discriminatedUnion("mode", [
  z.object({ shop: z.uuid(), mode: z.literal("menu") }).strict(),
  z.object({ shop: z.uuid(), mode: z.literal("selection"), selection: z.array(z.uuid()).min(1).max(30)
    .refine(ids => new Set(ids).size === ids.length, "Escolha cada item uma vez.") }).strict(),
  z.object({ shop: z.uuid(), mode: z.literal("cart"), items: cartSchema, expected: z.number().int().min(0) }).strict(),
  z.object({ shop: z.uuid(), mode: z.literal("status"), order: z.uuid() }).strict(),
  z.object({ shop: z.uuid(), mode: z.literal("payment"), order: z.uuid() }).strict(),
]);
export type FoodDraftInput = z.infer<typeof foodDraftSchema>;

async function foodAccess(actor: SessionContext, conversation: string, write: boolean) {
  if (!canUseModule(actor, "inbox", write) || !canUseModule(actor, "food", write) ||
      !await canReadConversation(actor, conversation) || !await verticalActive(actor.organizationId, "food")) return null;
  const { getConversation } = await import("@/server/inbox/queries");
  const row = await getConversation(actor.organizationId, conversation);
  if (!row || row.conversation.isTest || row.conversation.archived || row.contact.archivedAt ||
      row.contact.organizationId !== actor.organizationId || isUazGroup(row.contact.waIdentity)) return null;
  const history = canUseModule(actor, "contacts") && await canReadContact(actor, row.contact.id);
  return { contact: history ? row.contact.id : null };
}

async function foodContext(actor: SessionContext, conversation: string, write: boolean) {
  const access = await foodAccess(actor, conversation, write);
  if (!access) return null;
  const shops = (await foodShops(actor.organizationId)).filter(shop => shop.published);
  return { shops, ...access };
}

export type FoodOrderSummary = Pick<Order, "id" | "number" | "state" | "at" | "total"> & {
  shopId: string; shopName: string; label: string;
};
export type FoodOrderList = { count: number; orders: FoodOrderSummary[]; active: FoodOrderSummary | null };

// O cabeçalho não precisa do catálogo, do carrinho ou dos dados de entrega.
// O pedido ativo pode ser mais antigo que todos os pedidos recentes.
export async function foodOrderList(actor: SessionContext, conversation: string): Promise<FoodOrderList | null> {
  const access = await foodAccess(actor, conversation, false);
  if (!access?.contact) return null;
  const sql = getSql();
  const limit = 5;
  type Row = Omit<FoodOrderSummary, "label" | "at"> & { at: Date; count: number };
  const rows = await sql<Row[]>`
    with visible as (
      select o.id, o.number::text, o.state, o.created_at as at, o.total,
        s.id as "shopId", s.name as "shopName", count(*) over ()::int as count
      from food_order o
      join food_shop s on s.id = o.shop_id and s.organization_id = o.organization_id and s.published
      where o.organization_id = ${actor.organizationId} and o.contact_id = ${access.contact}
    )
    (select * from visible order by at desc, id limit ${limit})
    union
    (select * from visible where state not in ('completed', 'cancelled') order by at desc, id limit 1)
    order by at desc, id`;
  const summaries = rows.map(({ id, number, state, at, total, shopId, shopName }) => ({
    id, number, state, at: at.toISOString(), total, shopId, shopName, label: foodStates[state],
  }));
  const active = summaries.find(row => row.state !== "completed" && row.state !== "cancelled");
  return { count: rows[0]?.count ?? 0, orders: summaries.slice(0, limit), active: active ?? null };
}

type PaymentInfo = Pick<Order, "payment" | "payState" | "state" | "source">;
export function canSharePayment(order: PaymentInfo) {
  return order.source !== "ifood" && order.state === "awaiting" && order.payState === "pending" &&
    (order.payment === "pix" || order.payment === "card");
}

// Os pedidos anteriores ao carrinho estruturado só podem ser repetidos quando
// a correspondência de produto, tamanho e adicionais é inequívoca.
function legacyItem(line: FoodLine, menu: Product[]): Cart[number] | undefined {
  const candidates = menu.filter(product => product.name === line.name);
  const product = candidates[0];
  if (!product || candidates.length !== 1) return;
  const sizes = product.recipe.sizes.filter(size => size.name === line.size);
  if (line.size && sizes.length !== 1) return;
  const extras: Record<string, string[]> = {};
  for (const name of line.extras) {
    const matches = product.recipe.groups.flatMap(group => group.options
      .filter(option => option.name === name).map(option => ({ group: group.id, id: option.id })));
    if (matches.length !== 1 || !matches[0]) return;
    const item = matches[0];
    extras[item.group] = [...(extras[item.group] ?? []), item.id];
  }
  return { product: product.id, size: sizes[0]?.id, qty: line.qty, extras, note: "" };
}

export function repeatFoodCart(lines: FoodLine[], menu: Product[]): Cart | null {
  const parsed = cartSchema.safeParse(lines.map(line => line.cartItem ?? legacyItem(line, menu)));
  if (!parsed.success) return null;
  const items = parsed.data.map(item => ({ ...item, note: "" }));
  try { priceFoodCart(items, menu); }
  catch (error) { if (error instanceof FoodError) return null; throw error; }
  return items;
}

function orderSummary(order: Order, menu: Product[]) {
  return {
    id: order.id, number: order.number, state: order.state, at: order.at, total: order.total,
    payment: payStates[order.payState as keyof typeof payStates] ?? "A confirmar",
    canPay: canSharePayment(order), fulfillment: order.fulfillment, source: order.source,
    items: order.lines.map(({ name, size, qty, extras, cents }) => ({ name, size, qty, extras, cents })),
    repeat: order.source === "ifood" ? null : repeatFoodCart(order.lines, menu),
  };
}

export async function foodDesk(actor: SessionContext, conversation: string, shopId?: string, orderId?: string) {
  const context = await foodContext(actor, conversation, false);
  if (!context) return null;
  const { shops, contact } = context;
  if (orderId && (!shopId || !contact)) return null;
  const shop = shopId ? shops.find(item => item.id === shopId) : shops[0];
  if (!shop) return shopId ? null : { shop: null };
  const [{ menu, delivery }, recent] = await Promise.all([
    foodCatalog(shop.id),
    contact ? staffOrders(actor.organizationId, shop.id, contact, { page: 1, search: "" }) : [],
  ]);
  const orders: Order[] = recent.slice(0, orderPageSize);
  // A fila da cozinha prioriza o prazo de preparo, não a data usada no histórico.
  if (orderId && contact && !orders.some(order => order.id === orderId)) {
    const target = await staffOrderDetail(actor.organizationId, shop.id, orderId, contact);
    if (!target) return null;
    orders.unshift(target);
    if (orders.length > orderPageSize) orders.pop();
  }
  return {
    shop: {
      id: shop.id, name: shop.name, slug: shop.slug, logo: shop.logo, cover: shop.cover, prep: shop.prep,
      timezone: shop.timezone, open: accepting(shop, new Date()), paused: shop.paused, scheduled: shop.scheduled,
      pickup: shop.pickup, delivery: delivery.length > 0,
    },
    shops: shops.map(({ id, name }) => ({ id, name })),
    menu, history: !!contact, orders: orders.map(order => orderSummary(order, menu)),
    moreOrders: recent.length > orderPageSize, writable: canUseModule(actor, "food", true) && canUseModule(actor, "inbox", true),
  };
}
export type FoodDesk = NonNullable<Awaited<ReturnType<typeof foodDesk>>>;
export type FoodDeskView = Extract<FoodDesk, { shop: { id: string } }>;

type StatusInput = Pick<Order, "number" | "fulfillment" | "state" | "total" | "payState" | "at">;
type Step = { state: Order["state"]; at: string };
export function foodStatusText(shop: Pick<Shop, "timezone" | "name">, order: StatusInput, events: Step[]) {
  const date = new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: shop.timezone,
  });
  const delivery = order.fulfillment === "delivery";
  const steps: Order["state"][] = ["awaiting", "new", "preparing", "ready", ...(delivery ? ["dispatched" as const] : []), "completed"];
  const labels = { ...foodStates, new: "Pedido recebido", completed: delivery ? "Entregue" : "Concluído" };
  const text = [
    shop.name + " · Pedido #" + order.number,
    foodKinds[order.fulfillment] + " · " + moneyFood(order.total) + " · " + (payStates[order.payState as keyof typeof payStates] ?? "A confirmar"),
    "",
  ];
  for (const step of [...steps, "cancelled" as const]) {
    const recorded = events.find(event => event.state === step);
    if (recorded) text.push("✅ " + labels[step] + " · " + date.format(new Date(recorded.at)));
    else if (step === order.state) text.push("✅ " + labels[step]);
    else if (order.state !== "cancelled" && step !== "cancelled" && steps.indexOf(step) > steps.indexOf(order.state))
      text.push("⬜ " + labels[step]);
  }
  return text.join("\n");
}

export async function prepareFoodDraft(actor: SessionContext, conversation: string, input: FoodDraftInput) {
  const context = await foodContext(actor, conversation, true);
  const shop = context?.shops.find(item => item.id === input.shop);
  if (!context || !shop) return null;
  if (input.mode === "status" || input.mode === "payment") {
    if (!context.contact) return null;
    const order = await staffOrderDetail(actor.organizationId, shop.id, input.order, context.contact);
    if (!order) return null;
    const payment = input.mode === "payment";
    if (payment && !canSharePayment(order)) throw new FoodError("Este pedido não aguarda pagamento. Atualize o histórico.");
    // O portal confere o pagamento de novo. Nenhuma cobrança é criada pelo painel.
    const url = order.source !== "ifood"
      ? new URL("/cardapio/" + shop.slug + "/pedido/" + order.id, getEnv().APP_BASE_URL).href : undefined;
    const title = (payment ? "Pagamento" : "Andamento") + " do pedido #" + order.number;
    const foodAction = url ? (payment ? "Pagar pedido" : "Acompanhar pedido") : undefined;
    const body = payment
      ? shop.name + " · Pedido #" + order.number + "\nTotal de " + moneyFood(order.total) +
        " · " + (order.payment === "pix" ? "Pix" : "Cartão")
      : foodStatusText(shop, order, await orderEvents(shop, order.id));
    return { title, url, foodAction, text: url ? body + "\n\n" + foodAction + "\n" + url : body };
  }
  const items = input.mode === "cart" ? input.items : [];
  const selection = input.mode === "selection" ? input.selection : [];
  const result = await createFoodShare(actor.organizationId, shop.id, conversation, input.mode, items, selection, actor.userId,
    ...input.mode === "cart" ? [input.expected] as const : [] as const);
  if (input.mode === "cart" && result.subtotal !== input.expected)
    throw new FoodError("O preço mudou. Atualize o cardápio e revise a sacola.");
  return { url: result.url, subtotal: result.subtotal, selected: input.mode === 'selection' ? result.selected : undefined };
}
