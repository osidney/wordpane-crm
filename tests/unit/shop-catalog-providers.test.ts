import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchShopCatalog, publicCatalogUrl } from "@/server/shop-orders/catalog-providers";
import { shopJson, ShopSyncError } from "@/server/shop-orders/http";

vi.mock("@/server/shop-orders/http", () => ({ shopJson: vi.fn(), ShopSyncError: class extends Error {} }));

const request = vi.mocked(shopJson);
beforeEach(() => { request.mockReset(); });
const credentials = { token: "example-id", secret: "example-secret" };
const image = "https://images.example.com/p.jpg";
const link = "https://shop.example.com/p";
const woo = { provider: "woocommerce", account: "https://shop.example.com/sub", credentials } as const;
const shopify = { provider: "shopify", account: "shop.myshopify.com", credentials } as const;
const nuvem = { provider: "nuvemshop", account: "25", credentials } as const;
const ml = { provider: "mercadolivre", account: "50", credentials } as const;
const hotmart = { provider: "hotmart", account: "Produtor", credentials } as const;

describe("Links e credenciais do catálogo", () => {
  it("aceita URLs comerciais e rejeita credenciais, redes privadas, painel e links assinados", () => {
    expect(publicCatalogUrl(link + "?variant=42")).toBe(link + "?variant=42");
    for (const url of [
      "http://shop.example.com", "javascript:alert(1)", "https://shop.example.com:8443",
      "https://shop.local", "https://foo.localhost", "https://shop", "https://127.1/", "https://[::1]/",
      "https://user:pass@shop.example.com", link + "?access_token=abcd", link + "?%73ecret=xyz",
      link + "?X-Amz-Signature=xyz", link + "/%77p-admin", link + "/admin/orders", link + "#token=xyz",
      link + "/".repeat(4096),
    ]) expect(publicCatalogUrl(url)).toBeNull();
  });
  it("não envia tokens a uma origem não autorizada", async () => {
    await expect(fetchShopCatalog({ ...shopify, account: "shop.myshopify.com.fake.com" })).rejects.toThrow(ShopSyncError);
    await expect(fetchShopCatalog({ ...woo, account: "https://10.0.0.1" })).rejects.toThrow(ShopSyncError);
    await expect(fetchShopCatalog({ ...woo, credentials: { token: "key" } })).rejects.toThrow(ShopSyncError);
    await expect(fetchShopCatalog({ ...ml, account: "50/../23" })).rejects.toThrow(ShopSyncError);
    expect(request).not.toHaveBeenCalled();
  });
  it("oculta detalhes de falhas de transporte e dados privados devolvidos pela loja", async () => {
    request.mockRejectedValueOnce(new Error(credentials.secret));
    await expect(fetchShopCatalog(woo)).rejects.toThrow("Não foi possível consultar o catálogo da loja.");
    request.mockResolvedValueOnce({ value: "BRL" })
      .mockResolvedValueOnce([{ id: 1, status: "publish", name: credentials.secret, type: "simple", permalink: link }]);
    await expect(fetchShopCatalog(woo)).rejects.toThrow(ShopSyncError);
  });
});

describe("Catálogo WooCommerce", () => {
  const simple = { id: 1, type: "simple", status: "publish", name: "Caneca", permalink: link, price: "0", stock_status: "outofstock" };
  it("consulta a moeda da loja e as variantes publicadas com permalinks próprios", async () => {
    request.mockResolvedValueOnce({ value: "EUR" }).mockResolvedValueOnce([
      simple, { ...simple, id: 2, status: "draft" }, { ...simple, id: 3, catalog_visibility: "hidden" },
      { ...simple, id: 4, type: "variable", stock_quantity: 7, images: [{ src: image }] },
    ]).mockResolvedValueOnce([
      { id: 7, status: "publish", permalink: link + "?attribute_cor=azul", attributes: [{ option: "Azul" }],
        sku: "A", price: "39.90", stock_status: "instock", manage_stock: "parent" },
      { id: 8, status: "publish", permalink: link + "?attribute_cor=verde", attributes: [{ option: "Verde" }],
        stock_quantity: -1, stock_status: "onbackorder", image: { src: "http://bad.example.com" } },
    ]);
    const items = await fetchShopCatalog(woo);
    expect(request.mock.calls.map(([url]) => url.pathname)).toEqual([
      "/sub/wp-json/wc/v3/settings/general/woocommerce_currency", "/sub/wp-json/wc/v3/products",
      "/sub/wp-json/wc/v3/products/4/variations",
    ]);
    expect(request.mock.calls[0]?.[1]).toEqual({ Authorization: "Basic " + Buffer.from("example-id:example-secret").toString("base64") });
    expect(items).toHaveLength(3);
    expect(items[0]).toMatchObject({ productId: "1", externalId: "1", currency: "EUR", price: 0, available: false });
    expect(items[1]).toMatchObject({ productId: "4", externalId: "4:7", variant: "Azul", sku: "A", price: 39.9,
      url: link + "?attribute_cor=azul", stock: 7, available: true, imageUrl: image });
    expect(items[2]).toMatchObject({ stock: 0, available: true, imageUrl: image, price: null });
  });
  it("recusa páginas repetidas em vez de publicar um catálogo parcial", async () => {
    const page = Array.from({ length: 50 }, (_, i) => ({ ...simple, id: i + 1 }));
    request.mockResolvedValueOnce({ value: "BRL" }).mockResolvedValue(page);
    await expect(fetchShopCatalog(woo)).rejects.toThrow(ShopSyncError);
    expect(request.mock.calls.slice(1).map(([url]) => url.searchParams.get("page"))).toEqual(["1", "2"]);
  });
});

describe("Catálogo Shopify", () => {
  const variant = { legacyResourceId: "51", title: "Default Title", price: "22.90", inventoryQuantity: 0, availableForSale: false,
    product: { legacyResourceId: "40", status: "ACTIVE", title: "Camisa", onlineStoreUrl: link, featuredMedia: { preview: { image: { url: image } } } } };
  const page = (nodes: unknown[], endCursor: string | null) => ({
    data: { shop: { currencyCode: "USD" }, productVariants: { nodes, pageInfo: { hasNextPage: !!endCursor, endCursor } } },
  });
  it("pagina variantes e respeita canal publicado, moeda e disponibilidade", async () => {
    request.mockResolvedValueOnce(page([variant, { ...variant, product: { ...variant.product, onlineStoreUrl: null } }], "abc"))
      .mockResolvedValueOnce(page([{ ...variant, legacyResourceId: "52", title: "Azul / M", sku: "CAM-M", availableForSale: true }], null));
    const items = await fetchShopCatalog(shopify);
    expect(request.mock.calls[0]?.[0].hostname).toBe(shopify.account);
    expect(request.mock.calls[0]?.[1]["X-Shopify-Access-Token"]).toBe(credentials.token);
    expect(JSON.parse(request.mock.calls[1]![3]!).variables).toEqual({ after: "abc" });
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ productId: "40", externalId: "40:51", variant: null, available: false, price: 22.90,
      currency: "USD", url: link + "?variant=51", imageUrl: image });
    expect(items[1]).toMatchObject({ externalId: "40:52", variant: "Azul / M", available: true, sku: "CAM-M" });
  });
  it("rejeita erro GraphQL com dados parciais e paginação sem cursor", async () => {
    request.mockResolvedValueOnce({ ...page([variant], null), errors: [{ message: credentials.secret }] });
    await expect(fetchShopCatalog(shopify)).rejects.toThrow("A Shopify recusou");
    const broken = page([variant], null);
    broken.data.productVariants.pageInfo.hasNextPage = true;
    request.mockResolvedValueOnce(broken);
    await expect(fetchShopCatalog(shopify)).rejects.toThrow(ShopSyncError);
  });
});

describe("Catálogo Nuvemshop", () => {
  const info = { id: 25, main_currency: "BRL", main_language: "pt", domains: ["www.loja.com.br"] };
  it("combina domínio, idioma, valor promocional, imagem e controle de estoque", async () => {
    const item = {
      id: 90, published: true, name: { pt: "Boné", en: "Cap" }, handle: { pt: "bone" },
      images: [{ id: 20, src: "//images.example.com/p.jpg" }],
      variants: [
        { id: 1, price: "90.00", promotional_price: "75.00", stock_management: true, stock: 0,
          values: [{ pt: "Azul" }, { pt: "G" }], image_id: 20, sku: "az-g" },
        { id: 2, price: "25", promotional_price: null, stock_management: false, stock: null, values: [] },
      ],
    };
    request.mockResolvedValueOnce(info).mockResolvedValueOnce([item, { ...item, id: 91, published: false }]);
    const items = await fetchShopCatalog(nuvem);
    expect(request.mock.calls[0]?.[0].pathname).toBe("/2025-03/25/store");
    expect(request.mock.calls[1]?.[1]).toMatchObject({ Authorization: "Bearer example-id", "User-Agent": expect.any(String) });
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ productId: "90", externalId: "90:1", title: "Boné", variant: "Azul / G",
      url: "https://www.loja.com.br/produtos/bone/?variant=1", price: 75, stock: 0, available: false, imageUrl: image });
    expect(items[1]).toMatchObject({ variant: null, price: 25, stock: null, available: true });
  });
  it("impede a importação de uma loja diferente", async () => {
    request.mockResolvedValueOnce({ ...info, id: 26 });
    await expect(fetchShopCatalog(nuvem)).rejects.toThrow(ShopSyncError);
  });
});

describe("Catálogo Mercado Livre", () => {
  const item = { id: "MLB301", seller_id: 50, status: "active", title: "Tênis", currency_id: "BRL", price: 30,
    permalink: "https://produto.mercadolivre.com.br/MLB-301-tenis", available_quantity: 1 };
  const search = { results: [item.id], paging: { total: 1 } };
  it("lê anúncios por scan e bulk com variante, SKU e imagem", async () => {
    request.mockResolvedValueOnce({ results: [item.id], paging: { total: 2 }, scroll_id: "scroll+/=" })
      .mockResolvedValueOnce([{ id: item.id, status_code: 200, body: { ...item,
        pictures: [{ id: "img", secure_url: image }], variations: [
          { id: 90, price: 22, available_quantity: 0, picture_ids: ["img"],
            attributes: [{ id: "SELLER_SKU", value_name: "R-40" }], attribute_combinations: [{ value_name: "40" }] },
        ] } }])
      .mockResolvedValueOnce({ results: ["MLB302"], paging: { total: 2 }, scroll_id: "scroll+/=" })
      .mockResolvedValueOnce([{ id: "MLB302", status_code: 200, body: { ...item, id: "MLB302" } }]);
    const items = await fetchShopCatalog(ml);
    expect(request.mock.calls[1]?.[0].pathname).toBe("/items/bulk");
    expect(request.mock.calls[2]?.[0].searchParams.get("scroll_id")).toBe("scroll+/=");
    expect(items[0]).toMatchObject({ productId: "MLB301", externalId: "MLB301:90", price: 22, sku: "R-40", available: false,
      stock: 0, imageUrl: image, variant: "40", url: item.permalink });
    expect(items[1]).toMatchObject({ externalId: "MLB302", stock: 1, available: true });
  });
  it("rejeita lotes incompletos, anúncios de terceiros ou falha parcial", async () => {
    for (const records of [[], [{ id: item.id, status_code: 200, body: { ...item, seller_id: 51 } }],
      [{ id: item.id, status_code: 403, body: item }]]) {
      request.mockResolvedValueOnce(search).mockResolvedValueOnce(records);
      await expect(fetchShopCatalog(ml)).rejects.toThrow(ShopSyncError);
    }
  });
});

describe("Ofertas do produtor Hotmart", () => {
  const product = { name: "Curso", ucode: "uuid-1", status: "ACTIVE" };
  const offer = { code: "promo", name: "Turma 1", price: { value: 19.5, currency_code: "BRL" },
    direct_offer_link_for_creator: "https://pay.hotmart.com/A123A?off=promo" };
  const page = (items: unknown[], next?: string) => ({ items, page_info: { next_page_token: next } });
  it("usa OAuth separado do webhook e apenas checkout confirmado pelo produtor em cada página", async () => {
    request.mockResolvedValueOnce({ access_token: "test-access" })
      .mockResolvedValueOnce(page([product], "products-token"))
      .mockResolvedValueOnce(page([offer], "offers-token"))
      .mockResolvedValueOnce(page([
        { ...offer, code: "mismatch" }, { ...offer, direct_offer_link_for_creator: null },
        { ...offer, direct_offer_link_for_creator: "https://pay.hotmart.com.fake.com/X" },
        { ...offer, code: "full", name: "", direct_offer_link_for_creator: "https://pay.hotmart.com/A123A?off=full" },
      ]))
      .mockResolvedValueOnce(page([{ ...product, status: "PAUSED" }]));
    const items = await fetchShopCatalog(hotmart);
    const [url, headers, method, body] = request.mock.calls[0]!;
    expect(url.href).toBe("https://api-sec-vlc.hotmart.com/security/oauth/token");
    expect(method).toBe("POST");
    expect(headers.Authorization).toBe("Basic " + Buffer.from("example-id:example-secret").toString("base64"));
    expect(new URLSearchParams(body).get("grant_type")).toBe("client_credentials");
    expect(request.mock.calls[2]?.[0].pathname).toBe("/products/api/v1/products/uuid-1/offers");
    expect(request.mock.calls[2]?.[1]).toEqual({ Authorization: "Bearer test-access" });
    expect(request.mock.calls[3]?.[0].searchParams.get("page_token")).toBe("offers-token");
    expect(request.mock.calls[4]?.[0].searchParams.get("page_token")).toBe("products-token");
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ productId: "uuid-1", externalId: "uuid-1:promo", sku: "promo",
      title: "Curso", variant: "Turma 1", price: 19.5, currency: "BRL", url: offer.direct_offer_link_for_creator });
    expect(items[1]).toMatchObject({ variant: "Oferta full" });
    expect(JSON.stringify(items)).not.toContain("test-access");
  });
  it("descarta a importação por inteiro se faltar a página de ofertas", async () => {
    request.mockResolvedValueOnce({ access_token: "test-access" }).mockResolvedValueOnce(page([product]))
      .mockResolvedValueOnce(page([offer], "more")).mockResolvedValueOnce({ error: "test-access" });
    await expect(fetchShopCatalog(hotmart)).rejects.toThrow(ShopSyncError);
  });
});
