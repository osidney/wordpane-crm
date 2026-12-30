import type { RefObject } from "react";
import { includesShopUrl, type CatalogRow } from "@/lib/shop-assistance";
import { guardarEn, leerDe, leerBorrador } from "@/lib/borradores";
import type { ShopOrderCard } from "@/lib/shop-orders";
import type { Channel } from "@/lib/channels";
import { CHANNEL_CAPABILITIES } from "@/server/channels/capabilities";
import { trackingLinks, trackingMessage } from "@/lib/shop-delivery";
import { httpsUrl, orderAmount } from "./shop-order-details";

export type ShopDraft = {
  title: string;
  text: string;
  url?: string;
  imageUrl?: string | null;
  itemId?: string;
  shareId?: string;
  foodAction?: string;
};

export type ShopEditor = {
  open?: () => void;
  openFood?: () => void;
  selection?: ShopDraft;
  select: (value?: ShopDraft) => void;
  insert: RefObject<((value: ShopDraft) => string | null) | null>;
};

export const productCommand = { id: "shop:produto", atajo: "produto", texto: "Buscar um produto na loja e inserir o link na resposta" };
export const foodCommand = { id: "food:cardapio", atajo: "cardapio", texto: "Abrir o cardápio, montar uma sacola ou consultar pedidos" };

export function groupProducts(rows: CatalogRow[]) {
  const groups = new Map<string, CatalogRow[]>();
  for (const row of rows) {
    const key = row.connectionId + ":" + row.productId;
    const group = groups.get(key);
    if (group) group.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.entries()];
}

export type DraftProduct = Pick<CatalogRow, "id" | "title" | "variant" | "price" | "currency" | "imageUrl">;

export function productDraft(row: DraftProduct, prepared: { url: string; shareId: string }): ShopDraft {
  const { url, shareId } = prepared;
  // Em desenvolvimento, o redirecionamento do próprio CRM pode ser local.
  const local = typeof window !== "undefined" && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)
    && new URL(url).origin === window.location.origin;
  if ((!httpsUrl(url) && !local) || !shareId) throw new Error("O link do produto está indisponível.");
  const title = [row.title, row.variant, orderAmount(row.price, row.currency)].filter(Boolean).join(" · ");
  return { title, text: title + "\n" + url, imageUrl: row.imageUrl, itemId: row.id, url, shareId };
}

export function accessDraft(title: string, url: string, imageUrl?: string | null): ShopDraft {
  return {
    title: "Acesso a " + title, url, imageUrl,
    text: "Para acessar " + title + ", entre na área de compras com o e-mail usado na compra.\n" + url,
  };
}

export function trackingDraft(order: ShopOrderCard): ShopDraft | null {
  const text = trackingMessage(order);
  if (!text) return null;
  return {
    title: "Rastreio do pedido " + order.number,
    text,
    url: trackingLinks(order).find(t => t.url)?.url ?? undefined,
  };
}

// Uma URL editada, inclusive com outro sufixo, não comprova o envio da oferta.
export function hasSelection(text: string, selection?: ShopDraft): selection is ShopDraft {
  if (!selection) return false;
  return selection.url ? includesShopUrl(text, selection.url) : text.includes(selection.text);
}

// Guarda o vínculo pelo mesmo prazo e sob o prefixo limpo pelo logout dos rascunhos.
export function saveShopDraft(key: string, value?: ShopDraft) {
  try { guardarEn(window.localStorage, "responder", key, value?.shareId ? JSON.stringify(value) : ""); }
  catch { /* O editor também funciona sem armazenamento local. */ }
}

export function readShopDraft(key: string, id: string): ShopDraft | undefined {
  try {
    const stored = leerDe(window.localStorage, "responder", key);
    if (!stored) return;
    const value = JSON.parse(stored) as ShopDraft;
    if (typeof value?.shareId === "string" && typeof value.url === "string" && typeof value.title === "string"
      && typeof value.text === "string" && hasSelection(leerBorrador("responder", id), value)) return value;
  } catch { /* O texto do editor segue disponível mesmo sem a prévia. */ }
}

export function removeSelection(text: string, selection?: ShopDraft) {
  if (!hasSelection(text, selection)) return text;
  const part = text.includes(selection.text) ? selection.text : selection.url;
  if (!part) return text;
  return text.replace(part, "").replace(/\n{3,}/g, "\n\n").trimEnd();
}

export function mergeDraft(text: string, selection: ShopDraft | undefined, next: ShopDraft) {
  const base = removeSelection(text, selection).trimEnd();
  return base ? base + "\n" + next.text : next.text;
}

export function draftTooLong(text: string, channel: Channel) {
  const { maxTextBytes, maxTextChars } = CHANNEL_CAPABILITIES[channel];
  return (maxTextChars !== null && [...text].length > maxTextChars) ||
    (maxTextBytes !== null && new TextEncoder().encode(text).length > maxTextBytes);
}
