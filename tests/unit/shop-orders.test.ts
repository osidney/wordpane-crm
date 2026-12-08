import { describe, expect, it, vi } from "vitest";
import type { ShopProvider } from "@/lib/shop-orders";
import { shopJson } from "@/server/shop-orders/http";
import { normalizeShopOrder, normalizeShopPhone, pullShopOrders, shopAccount } from "@/server/shop-orders/providers";

vi.mock("@/server/shop-orders/http",()=>{
  class ShopSyncError extends Error {}
  const shopJson=vi.fn();
  return {ShopSyncError,shopJson};
});

const phone="(11) 99999-0001";
const orderCases: [ShopProvider,Record<string,unknown>][] = [
  ["woocommerce",{id:1,billing:{phone},line_items:[{name:"Camiseta",quantity:2}]}],
  ["nuvemshop",{id:1,contact_phone:phone,products:[{name:"Camiseta",quantity:2}]}],
  ["shopify",{id:1,phone,lineItems:{nodes:[{title:"Camiseta",quantity:2}]}}],
  ["shopee",{order_sn:"1",recipient_address:{phone},item_list:[{item_name:"Camiseta",model_quantity_purchased:2}]}],
  ["mercadolivre",{id:1,buyer:{phone},order_items:[{item:{title:"Camiseta"},quantity:2}]}],
  ["lojaintegrada",{numero:1,cliente:{telefone_celular:phone},itens:[{nome:"Camiseta",quantidade:"2.0"}]}],
  ["yampi",{id:1,customer:{data:{phone}},items:{data:[{product:{name:"Camiseta"},quantity:2}]}}],
];

describe("pedidos de lojas",()=>{
  it.each(orderCases)("normaliza os itens de %s", (provider,payload) => {
    expect(normalizeShopOrder(provider,payload,"loja.myshopify.com")).toMatchObject({
      externalId:"1",items:[{name:"Camiseta",quantity:2}],
      phone:provider==="shopee" || provider==="mercadolivre" ? null : "5511999990001",
    });
  });
  it("exige telefone completo, rejeitando números mascarados",()=>{
    expect(normalizeShopPhone("+55 (11) 99999-0001")).toBe("5511999990001");
    expect(normalizeShopPhone("********001")).toBeNull();
  });
  it("valida a origem antes de usar credenciais e ignora URL insegura",()=>{
    expect(()=>shopAccount("woocommerce","http://10.0.0.1")).toThrow();
    expect(()=>shopAccount("shopify","loja.example.com")).toThrow();
    expect(normalizeShopOrder("nuvemshop",{id:1,shipping_tracking_url:"javascript:alert(1)"},"123")?.tracking).toEqual([]);
  });
  it("usa a consulta e o detalhe documentados para Loja Integrada",async()=>{
    const mocked=vi.mocked(shopJson);
    mocked.mockReset().mockResolvedValueOnce({objects:[{numero:172}],meta:{next:null}})
      .mockResolvedValueOnce({numero:172,itens:[{nome:"Livro",quantidade:2}],envios:[{objeto:"R123"}]});
    const results=[];
    for await(const page of pullShopOrders({account:"loja",provider:"lojaintegrada",credentials:{token:"test"}},new Date())) results.push(...page);
    expect(mocked.mock.calls.map(([address])=>address.pathname)).toEqual(["/v1/pedido/search","/v1/pedido/172"]);
    expect(results[0]).toMatchObject({number:"172",tracking:[{code:"R123",url:null}]});
  });
});
