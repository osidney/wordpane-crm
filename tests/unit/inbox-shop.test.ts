import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CatalogRow, ShopCatalogView } from "@/lib/shop-assistance";
import type { ShopOrderCard } from "@/lib/shop-orders";
import { guardarEn, limpiarEn } from "@/lib/borradores";
import { accessDraft, draftTooLong, groupProducts, hasSelection, mergeDraft, productDraft,
  readShopDraft, removeSelection, saveShopDraft, trackingDraft } from "@/components/inbox/shop-draft";
import { ProductCard } from "@/components/inbox/shop-products";
import { Purchase } from "@/components/inbox/shop-purchases";
import { ShopDeal } from "@/components/inbox/shop-events";

const row: CatalogRow = {
  id: "item", connectionId: "store", store: "Serra", platform: "WooCommerce", provider: "woocommerce",
  externalId: "caf:250", productId: "caf", variant: "250 g", title: "Café", sku: "CAF250", available: true,
  imageUrl: "https://serra.example/image.jpg", url: "https://serra.example/cafe", price: 39.9, currency: "BRL",
  stock: 4, digital: false, syncedAt: "2026-11-30", sends: 12, favorite: true, purchased: false, accessUrl: null,
};
const offer: CatalogRow = { ...row, provider: "hotmart", platform: "Hotmart", digital: true, title: "Barista",
  variant: "Curso completo", stock: null, productId: "a", price: 197 };
const order: ShopOrderCard = {
  connectionId: "store", store: "Serra", platform: "WooCommerce", externalId: "1234", number: "#1234",
  placedAt: null, syncedAt: null, amount: 560, currency: "BRL", items: [{ name: "Café", quantity: 1, itemId: "item" }],
  status: "Pago", shipping: "Enviado", payment: "Pago", url: "https://serra.example/admin",
  tracking: [{code: "AB123456789BR", url: "https://tracking.example/123"}, { code: null, url: "javascript:alert()" }],
};
const prepared = { url: "https://example.test/loja/p/share", shareId: "share" };
const choice = productDraft(row, prepared);
afterEach(() => vi.unstubAllGlobals());

describe("Loja na conversa · rascunhos", () => {
  it("mantém texto anterior e oferece apenas uma seleção para a resposta", () => {
    const draft = mergeDraft("Olá!", undefined, choice);
    expect(draft).toContain("Olá!\nCafé · 250 g · R$");
    expect(draft).toContain("39,90\n" + prepared.url);
    expect(removeSelection(draft, choice)).toEqual("Olá!");
    const checkout = productDraft(offer, { ...prepared, url: "https://example.test/loja/p/other" });
    expect(mergeDraft(draft, choice, checkout)).toEqual("Olá!\n" + checkout.text);
    expect(removeSelection("Confira aqui\n" + prepared.url, choice)).toEqual("Confira aqui");
  });
  it("só mantém o vínculo enquanto o link exato estiver presente", () => {
    expect(hasSelection("Nova mensagem " + prepared.url + "!", choice)).toBe(true);
    expect(hasSelection(prepared.url + "outro", choice)).toBe(false);
    expect(hasSelection("https://redirect.example/?next=" + prepared.url, choice)).toBe(false);
    expect(hasSelection("Mensagem sem link", choice)).toBe(false);
    expect(() => productDraft(row, { ...prepared, url: "javascript:alert()" })).toThrow();
    expect(() => productDraft(row, { ...prepared, url: "https://login:senha@loja.example" })).toThrow();
  });
  it("recupera o vínculo só do rascunho da conversa e limpa ao sair", () => {
    const map = new Map<string, string>();
    const store = { get length() { return map.size; }, key: (n: number) => [...map.keys()][n] ?? null,
      setItem: (k: string, value: string) => map.set(k, value), removeItem: (k: string) => map.delete(k),
      getItem: (k: string) => map.get(k) ?? null };
    vi.stubGlobal("window", { localStorage: store });
    guardarEn(store, "responder", "chat", choice.text);
    saveShopDraft("shop.user.chat", choice);
    expect(readShopDraft("shop.user.chat", "chat")).toEqual(choice);
    expect(readShopDraft("shop.user.chat", "outro")).toBeUndefined();
    expect(readShopDraft("shop.outro.chat", "chat")).toBeUndefined();
    limpiarEn(store);
    expect(readShopDraft("shop.user.chat", "chat")).toBeUndefined();
  });
  it("orienta acesso sem inserir dados pessoais nem o checkout", () => {
    const draft = accessDraft("Curso", "https://consumer.hotmart.com/");
    expect(draft.text).toContain("e-mail usado na compra");
    expect(draft.shareId).toBeUndefined();
  });
  it("inclui rastreio sem expor o link administrativo ou dados financeiros", () => {
    const draft = trackingDraft(order)!;
    expect(draft.text).toContain("AB123456789BR");
    expect(draft.text).toContain("https://tracking.example/123");
    expect(draft.text).not.toMatch(/admin|javascript|560/);
    expect(trackingDraft({ ...order, digital: true })).toBeNull();
    expect(trackingDraft({ ...order, tracking: [] })).toBeNull();
  });
  it("respeita caracteres e bytes do canal", () => {
    expect(draftTooLong("ã".repeat(501), "instagram")).toBe(true);
    expect(draftTooLong("ã".repeat(501), "whatsapp")).toBe(false);
    expect(draftTooLong("a".repeat(4097), "whatsapp")).toBe(true);
  });
});

describe("Loja na conversa · cartões", () => {
  const card = (rows: CatalogRow[], allow = true) => renderToStaticMarkup(createElement(ProductCard, {
    rows, customer: "Marina", busy: false, canOperate: allow, canInsert: allow,
    favorite: vi.fn(), prepare: vi.fn(), insert: vi.fn(), orders: vi.fn(),
  }));
  it("agrupa variações por produto e por loja, mantendo preço, foto, estoque e favorito", () => {
    const groups = groupProducts([row, { ...row, id: "v", variant: "1 kg" }, { ...row, connectionId: "outro" }]);
    expect(groups.map(([,items]) => items.length)).toEqual([2, 1]);
    const html = card(groups[0]![1]);
    for (const label of ["Variação", "250 g", "1 kg", "4 em estoque", "SKU CAF250", "image.jpg", "Remover dos favoritos", "12 envios"]) expect(html).toContain(label);
    expect(card([{ ...row, available: false }])).toMatch(/disabled=""[^>]+aria-label="Inserir/);
    expect(card([row], false)).not.toMatch(/Inserir|favoritos/);
  });
  it("diferencia ofertas, compras reconhecidas e acesso indisponível", () => {
    expect(card([offer, { ...offer, id: "mentoria", variant: "Mentoria" }])).toMatch(/Oferta do produtor.*Mentoria.*Inserir checkout/);
    const purchased = { ...offer, purchased: true, accessUrl: "https://consumer.hotmart.com/" };
    expect(card([purchased])).toMatch(/Marina já comprou.*Orientar acesso/);
    expect(card([purchased])).not.toContain("Inserir checkout");
    expect(card([{ ...purchased, accessUrl: null }])).not.toContain("Orientar acesso");
  });
  it("mostra rastreio e recompra sem marcar entrega antes da confirmação", () => {
    const html = renderToStaticMarkup(createElement(Purchase, { order, insert: vi.fn(), canReorder: true, reorder: vi.fn(), details: vi.fn() }));
    expect(html).toContain("Inserir rastreio");
    expect(html).toContain("Inserir link de recompra");
    expect(html).toContain('data-current="false"');
  });
  it("só propõe enviar ao funil com permissão e envio confirmado", () => {
    const data: ShopCatalogView = { items: [], deals: [], connections: [], hasMore: false, canManage: false,
      lastShare: { id: "share", leadId: null, leadTitle: null, title: row.title }, canLink: true };
    const render = (overrides: Partial<ShopCatalogView>) => renderToStaticMarkup(createElement(ShopDeal,
      { data: { ...data, ...overrides }, endpoint: "/mock", onLinked: vi.fn() }));
    expect(render({ lastShare: null })).toBe("");
    expect(render({ canLink: false })).toBe("");
    expect(render({})).toContain("Vincular ao funil");
  });
});
