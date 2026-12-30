import { describe, expect, it } from "vitest";
import { canGuideShopAccess, includesShopUrl } from "@/lib/shop-assistance";
import {
  shopKeywords,
  productFacts,
  shopChoice,
} from "@/server/shop-orders/ai";
import { normalizeShopOrder } from "@/server/shop-orders/providers";
import { shareAddress } from "@/server/shop-orders/shares";

const url = "https://loja.example.com/produtos/cha?variant=10";
const base = "https://crm.example.com";
const product = {
  id: "1",
  connection: "Loja exemplo",
  purchased: false,
  digital: false,
  sku: "VE-10",
  title: "Chá verde",
  variant: "250 g",
  currency: "BRL",
  price: 12,
  url,
};
describe("Links do catálogo na conversa", () => {
  it("requer a URL completa e trata pontuação final", () => {
    expect(includesShopUrl("Segue\n" + url + ".", url)).toBe(true);
    for (const value of [
      "https://outro.example.com/?url=" + url,
      url + "&redirect=outro",
      url + "0",
      "sem produto",
    ])
      expect(includesShopUrl(value, url)).toBe(false);
  });
  it("só encaminha um endereço público seguro e preserva o anúncio do Mercado Livre", () => {
    expect(shareAddress("woocommerce", url, "abc", base)).toBe(
      base + "/loja/p/abc",
    );
    expect(shareAddress("mercadolivre", url, "abc", base)).toBe(url);
    expect(
      shareAddress("shopify", url, "abc", "http://instancia.example.com"),
    ).toBe(url);
    for (const target of [
      "http://loja.example.com/",
      "https://127.0.0.1/",
      "https://loja.example.com/wp-admin/",
      "https://loja.example.com/?token=foo",
    ])
      expect(shareAddress("shopify", target, "abc", base)).toBeNull();
  });
  it("só orienta acesso quando pago e sem bloqueios", () => {
    expect(canGuideShopAccess({ payment: "Pago", access: "Liberado" })).toBe(
      true,
    );
    for (const details of [
      { payment: "Pendente" },
      { status: "Estornado" },
      { status: "Parcialmente reembolsado" },
      { status: "Em contestação" },
      { status: "Cancelado" },
      { status: "Reembolsado" },
      { access: "Bloqueado" },
      { access: "Expirado" },
    ])
      expect(canGuideShopAccess({ payment: "Pago", ...details })).toBe(false);
  });
  it("mantém produto e variação do pedido ligados aos mesmos IDs do catálogo", () => {
    const orders = [
      normalizeShopOrder(
        "shopify",
        {
          id: "1",
          lineItems: {
            nodes: [
              {
                product: { id: "gid://shopify/Product/77" },
                variant: { id: "gid://shopify/ProductVariant/82" },
              },
            ],
          },
        },
        "loja.myshopify.com",
      ),
      normalizeShopOrder(
        "woocommerce",
        { id: 1, line_items: [{ product_id: 77, variation_id: 82 }] },
        base,
      ),
      normalizeShopOrder(
        "nuvemshop",
        { id: 1, products: [{ product_id: "77", variant_id: "82" }] },
        base,
      ),
      normalizeShopOrder(
        "mercadolivre",
        { id: 1, order_items: [{ item: { id: "77", variation_id: 82 } }] },
        base,
      ),
    ];
    for (const order of orders)
      expect(order?.items[0]).toMatchObject({
        productId: "77",
        catalogId: "77:82",
      });
  });
});
describe("Escolha de produto pela IA", () => {
  it("distingue termos específicos, nunca oferece um link na sugestão para o atendente", () => {
    expect(shopKeywords("Qual o preço do chá verde? Chá!")).toEqual([
      "cha",
      "verde",
    ]);
    expect(productFacts([product], false)).not.toContain(url);
    expect(productFacts([product], true)).toContain(url);
    expect(
      productFacts(
        [{ ...product, url: "", digital: true, purchased: true }],
        true,
      ),
    ).toContain("orientar acesso");
  });
  it("recusa links alterados, desconhecidos, múltiplos e variantes ambíguas", () => {
    expect(shopChoice([product], "Escolha o tamanho")).toBeNull();
    expect(shopChoice([product], "Aqui está\n" + url)).toEqual(product);
    for (const choice of [url + "&x=1", base, url + " " + base])
      expect(shopChoice([product], choice)).toBe(false);
    expect(
      shopChoice([product, { ...product, id: "2", variant: "500 g" }], url),
    ).toBe(false);
  });
});
