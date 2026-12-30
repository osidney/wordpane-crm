import { getSql } from "@/lib/db";
import { humanIntent } from "@/lib/agent-handoff";
import { selectedBusinesses } from "@/lib/agent-business";
import type { Decision } from "@/lib/agent-team";
import { FoodError, moneyFood, priceFoodCart, type Cart, type Product } from "@/lib/food";
import { botMenu, draftFoodCart } from "./cart";
import { foodCatalog } from "./service";

export type MenuAdvice = {
  shop: string;
  url: string;
  reply: string;
  items?: Cart;
  subtotal?: number;
};

export function canAdviseFood(decision: Decision) {
  return !!decision.agent?.permissions.includes("catalog") && selectedBusinesses(decision).includes("food")
    && !decision.requestedHuman && !decision.link?.stage;
}

export const foodGuidance = "Para cardápios, nunca confirme pedido, pagamento ou entrega. A sacola é apenas uma sugestão e o cliente precisa confirmar no cardápio. Não invente links, adicionais ou preços. Para restrições alimentares, peça confirmação da cozinha. Não utilize a cobrança avulsa para pedidos do cardápio.";

const normalize = (value: string) => value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "")
  .replace(/[^\p{L}\d]+/gu, " ").trim();
const name = (value: string) => value.replace(/https?:\S+|www\.\S+|[\p{C}<>]/giu, " ").trim().slice(0, 80);
const contains = (text: string, value: string) => !!normalize(value) && (" " + text + " ").includes(" " + normalize(value) + " ");

// Só interpretar como itens as instruções explícitas do próprio cliente.
// Se uma parte da frase não corresponder ao catálogo, não montar uma sacola parcial.
function exactCart(raw: string, menu: Product[]) {
  if (/[?\/]/.test(raw)) return;
  const request = raw.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim()
    .match(/^(?:eu )?(?:quero(?: pedir)?|vou querer|gostaria de pedir|adicion(?:e|a)|pedir)\s+(.+?)\s*(?:,? por favor)?[.!]*$/);
  if (!request?.[1]) return;
  const parts = request[1].split(/[,;+]|\s+e\s+/);
  if (parts.length > 8) return;
  const cart: Cart = [];
  for (const part of parts) {
    const match = normalize(part).match(/^(?:(\d{1,2}|um|uma|dois|duas|tres)(?:x)? )?(.+)$/);
    if (!match) return;
    const units: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3 };
    const qty = match[1] ? units[match[1]] ?? Number(match[1]) : 1;
    if (qty < 1 || qty > 30) return;
    const found: Cart = [];
    for (const product of menu) {
      if (!product.available || product.recipe.groups.some(group => group.min > 0)) continue;
      const options = product.recipe.sizes.length ? product.recipe.sizes : [undefined];
      for (const size of options) {
        if (normalize(product.name + " " + (size?.name ?? "")) !== match[2]) continue;
        found.push({ product: product.id, size: size?.id, qty, extras: {}, note: "" });
      }
    }
    if (found.length !== 1 || !found[0]) return;
    cart.push(found[0]);
  }
  return cart;
}

export function explainMenu(raw: string, store: { id: string; name: string; url: string }, menu: Product[]): MenuAdvice | null {
  const text = normalize(raw);
  if (!text || raw.length > 400 || humanIntent(raw) !== "other" ||
      /\b(nao|alerg\w*|restric\w*|sem|cancela\w*|reembolso|atraso|estorno|pagamento|pix|telefone|entregue|rastreio)\b/.test(text)) return null;
  const items = menu.filter(item => item.available && name(item.name));
  if (!items.length) return null;
  const base = { shop: store.id, url: store.url };
  const cart = exactCart(raw, items);
  if (cart?.length) {
    const priced = priceFoodCart(cart, items);
    const rows = priced.lines.map(row => row.qty + "× " + name(row.name) + (row.size ? " · " + name(row.size) : ""));
    const reply = [
      "Revise sua sacola de " + name(store.name), ...rows,
      "Subtotal sem entrega · " + moneyFood(priced.subtotal),
      "O pedido só será feito depois que você confirmar no cardápio.", store.url,
    ].join("\n");
    return { ...base, items: cart, subtotal: priced.subtotal, reply };
  }
  const matched = items.filter(item => contains(text, item.name));
  const listing = /\b(cardapio|menu|o que voces tem|fazer um pedido|quero pedir)\b/.test(text);
  const pairing = /\b(acompanha|acompanhamento|combina|complemento|sugere|recomenda)\b/.test(text);
  if (!listing && !matched.length && !pairing) return null;
  if (!listing && !matched.length && !/\b(prato|pizza|sobremesa|bebida|comida|lanche)\b/.test(text)) return null;
  const more = items.filter(item => !matched.includes(item) &&
    /\b(bebidas?|sobremesas?|acompanhamentos?|sucos?|porcoes)\b/.test(normalize(item.category)));
  const options = pairing && more.length ? more : matched.length ? matched : items;
  const list = [...options].sort((a,b) => Number(!!b.featured) - Number(!!a.featured)).slice(0, 5);
  const rows = list.map(item => {
    const choices = item.recipe.sizes.length || item.recipe.groups.length;
    return "• " + name(item.name) + (choices ? " · escolha as opções no cardápio" : " · " + moneyFood(item.price));
  });
  const heading = pairing && more.length ? "Para acompanhar, você pode escolher" : "Confira as opções de " + name(store.name);
  return { ...base, reply: [heading, ...rows, "Ver cardápio e escolher", store.url].join("\n") };
}

// A consulta ignora anexos, resumos e o texto sugerido pelo modelo. O contexto
// é verificável de novo após a aprovação e não contém histórico de outros contatos.
export async function menuAdvice(org: string, conversation: string, length = 2000, expectedText?: string): Promise<MenuAdvice | null> {
  const [current] = await getSql()<{ message: string }[]>
    `select m.text as message from conversation c
      join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
      join lateral (select text from message where organization_id=c.organization_id and conversation_id=c.id
        and direction='in' order by created_at desc,id desc limit 1) m on true
      where c.organization_id=${org} and c.id=${conversation} and c.channel='whatsapp' and c.ai_enabled
        and not c.archived and not c.is_test and not c.crm_confidential and c.handoff_at is null
        and p.archived_at is null and not p.ai_paused and p.wa_identity not like '%@g.us'
        and m.text is not null and char_length(m.text) between 1 and 400`;
  if (!current || (expectedText !== undefined && current.message.trim() !== expectedText.trim())) return null;
  const stores = (await botMenu(org)).filter(shop => shop.aiOrders && !shop.paused);
  const text = normalize(current.message);
  const target = stores.length === 1 ? stores : stores.filter(store => contains(text, store.name));
  if (!target.length && stores.length > 1 && /\b(cardapio|menu)\b/.test(text)) {
    const reply = "De qual loja gostaria de ver o cardápio? " + stores.map(shop => name(shop.name)).join(" · ");
    return reply.length <= length ? { shop: "", reply, url: "" } : null;
  }
  const store = target[0];
  if (!store || target.length !== 1) return null;
  const { menu } = await foodCatalog(store.id);
  const result = explainMenu(current.message, store, menu);
  if (!result || result.reply.length + (result.items ? 46 : 0) > Math.min(length, 2000)) return null;
  return result;
}

// Somente a entrega normal de um turno validado pode preparar a sacola.
// No Copiloto, respeite qualquer edição humana sem alterar o link aprovado.
export async function prepareMenuReply(org: string, conversation: string, advice: MenuAdvice, reply: string) {
  if (!advice.items || reply !== advice.reply) return reply;
  const share = await draftFoodCart(org, advice.shop, conversation, advice.items);
  if (share.subtotal !== advice.subtotal) throw new FoodError("O valor da sacola mudou. Revise os itens.");
  return reply.slice(0, -advice.url.length) + share.url;
}
