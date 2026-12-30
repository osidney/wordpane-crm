import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  halfChoices, lowestPrice, orderTrail, readDetails, repeatItems, repriceCart, saveDetails, tableFromLink, type PublicShop,
} from "@/app/cardapio/[slug]/portal";
import PublicMenu from "@/app/cardapio/[slug]/page";
import Tracking from "@/app/cardapio/[slug]/pedido/[id]/page";
import { FoodStore } from "@/app/cardapio/[slug]/store";
import { moneyFood, priceFoodCart, type Cart, type Product } from "@/lib/food";

const api=vi.hoisted(()=>({
  publishedShop:vi.fn(),findFoodOrder:vi.fn(),getFoodShare:vi.fn(),foodCatalog:vi.fn(),
}));
vi.mock("@/server/food/service",()=>({...api,accepting:()=>true,orderEvents:async()=>[]}));
vi.mock("@/server/food/cart",()=>({getFoodShare:api.getFoodShare}));
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:()=>{}}),notFound:()=>{throw new Error("Não encontrado");}}));

const shop:PublicShop={
  slug:"forno",storageKey:"test",name:"Forno da Vila",description:"Massa artesanal",logo:"",open:true,scheduled:true,
  paused:false,pickupAddress:"Centro",pickup:true,phone:"",prep:20,timezone:"America/Sao_Paulo",opens:"10:00",closes:"22:00",
  pix:true,onsite:true,card:true,tables:8,cashback:5,loyalty:1,delivery:{fee:600,minutes:12},
};
const item:Product={
  id:"f2025296-6d38-4d70-b4eb-9bc066775a40",name:"Margherita",available:true,category:"Pizzas",
  price:3100,description:"Manjericão fresco",photo:"",featured:true,pizza:true,
  recipe:{
    sizes:[{id:"g",name:"Grande",cents:900}],
    groups:[{id:"borda",name:"Borda",min:1,max:1,options:[
      {id:"requeijao",name:"Requeijão",cents:600},{id:"outra",name:"Chocolate",cents:750},
    ]}],
  },
};
const other={...item,id:"e44f4765-fa11-40f9-aeb3-1440ff295143",name:"Calabresa",price:3400};
const menu=[item,other];
const bag:Cart=[{product:item.id,half:other.id,qty:2,size:"g",extras:{borda:["requeijao"]},note:"Sem cebola"}];
const sample={payment:"pix",at:"2026-06-07T14:00:00Z",completed:null,fulfillment:"delivery",state:"new",payState:"paid"} as const;

afterEach(()=>vi.unstubAllGlobals());

describe("Portal de cardápios",()=>{
  it("mostra as escolhas da conversa, todos os meios disponíveis e a mesa do QR",()=>{
    const html=renderToStaticMarkup(createElement(FoodStore,{
      shop,menu,initial:bag,messages:"",selection:[item.id],table:4,
    }));
    for(const label of ["Sua sacola","Para você","Destaques","Entrega","Retirada","Número da mesa","Pix antecipado","Cartão online","Na mesa","½ Margherita + ½ Calabresa","Requeijão","Sem cebola","Revisar pedido"]) expect(html).toContain(label);
    expect(html).toContain('name="tableNumber"');
    expect(html).toContain("Preparo em 20 min");
    expect(html).not.toContain("32 min ou mais");
    expect(html).not.toContain('name="scheduledAt"');
    expect(html).not.toContain('name="address"');
  });

  it("não oferece pagamento nem agendamento para loja pausada",()=>{
    const html=renderToStaticMarkup(createElement(FoodStore,{
      shop:{...shop,paused:true},menu,initial:bag,messages:"",selection:[],
    }));
    expect(html).toContain("Pedidos pausados");
    expect(html).not.toContain("Revisar pedido");
    expect(html).not.toContain('name="document"');
  });

  it("limita os números de mesa, inclusive quando a loja desativou mesas",()=>{
    expect(tableFromLink("8",8)).toBe(8);
    for(const invalid of ["0","9"," 8","1e1",["1","2"],"2.5","-4"]) expect(tableFromLink(invalid,8)).toBeUndefined();
    expect(tableFromLink("1")).toBeUndefined();
  });

  it("não oferece combinações inválidas e inclui os grupos obrigatórios no preço inicial",()=>{
    expect(lowestPrice(item)).toBe(moneyFood(4600));
    const choices=halfChoices(item,[
      item,other,{...other,available:false},{...other,pizza:false},{...other,category:"Doces"},
      {...other,recipe:{groups:[],sizes:[{name:"Pequena",cents:0,id:"p"}]}},
    ],"g");
    expect(choices).toEqual([{id:other.id,name:"Calabresa",cents:4300}]);
    expect(priceFoodCart(bag,menu).subtotal).toBe(9800);
  });

  it("repete apenas os itens válidos, com preço atual, sem observações ou valores do pedido anterior",()=>{
    const {lines}=priceFoodCart(bag,menu);
    const rows=repeatItems(lines.map((line,index)=>({...line,cartItem:bag[index]})));
    expect(rows).toEqual([{...bag[0],note:""}]);
    expect(repeatItems(lines)).toEqual([]);
    expect(repriceCart(rows,[item])).toEqual([]);
    expect(priceFoodCart(repriceCart(rows,menu),[item,{...other,price:3800}]).subtotal).toBe(10600);
  });

  it("não inventa entrega, pagamento ou horários, e encerra a linha ao cancelar",()=>{
    const pickup=orderTrail({...sample,fulfillment:"pickup"},[{state:"new",at:sample.at}]);
    expect(pickup.map(step=>step.name)).toEqual(["Pedido recebido","Pix confirmado","Em preparo","Pronto para retirada","Retirado"]);
    expect(pickup.filter(step=>step.done)).toHaveLength(2);
    const cancelled=orderTrail({...sample,state:"cancelled",payState:"pending"},[]);
    expect(cancelled.map(step=>step.name)).toEqual(["Pedido recebido","Pedido cancelado"]);
    const delivery=orderTrail({...sample,state:"dispatched"},[{state:"dispatched",at:sample.at}]);
    expect(delivery.find(step=>step.name==="Saiu para entrega")?.done).toBe(true);
    expect(delivery.at(-1)).toMatchObject({name:"Entregue",done:false});
  });

  it("resgata a seleção da conversa sem itens na sacola nem dados internos da loja",async()=>{
    api.publishedShop.mockResolvedValue({...shop,id:"local",org:"empresa-privada"});
    api.foodCatalog.mockResolvedValue({menu:[{...item,cost:1234}],delivery:[]});
    api.getFoodShare.mockResolvedValue({mode:"selection",items:[],selection:[item.id]});
    const view=await PublicMenu({params:Promise.resolve({slug:shop.slug}),searchParams:Promise.resolve({carrinho:other.id})});
    expect(api.getFoodShare).toHaveBeenCalledWith("local",other.id);
    expect(view.props.cartId).toBe(other.id);
    expect(view.props.initial).toEqual([]);
    expect(view.props.selection).toEqual([item.id]);
    expect(view.props.menu[0]).not.toHaveProperty("cost");
    expect(view.props.shop).not.toHaveProperty("org");
  });

  it("usa só o saldo restante de pedidos concluídos e não mostra dados pessoais ao acompanhar",async()=>{
    api.publishedShop.mockResolvedValue({...shop,id:"local"});
    api.foodCatalog.mockResolvedValue({menu,delivery:[]});
    const order={...sample,id:other.id,state:"completed",earned:100,points:60,balance:45,phone:"private-phone",buyer:"private-buyer",address:"private-address",
      number:"23",total:9800,subtotal:9800,fee:0,rating:5,lines:priceFoodCart(bag,menu).lines.map((line,i)=>({...line,cartItem:bag[i]}))};
    api.findFoodOrder.mockResolvedValue(order);
    const params=Promise.resolve({slug:shop.slug,id:other.id});
    const view=await PublicMenu({params,searchParams:Promise.resolve({credito:other.id})});
    expect(view.props.credit).toEqual({id:other.id,value:45,apply:true});
    expect(api.findFoodOrder).toHaveBeenCalledWith("local",other.id);
    const html=renderToStaticMarkup(await Tracking({params}));
    expect(html).toContain("Usar crédito disponível");
    expect(html).toContain("Pedir de novo");
    expect(html).not.toContain("Sem cebola");
    expect(html).not.toContain("private-");
    api.findFoodOrder.mockResolvedValue({...order,balance:0});
    expect(renderToStaticMarkup(await Tracking({params}))).not.toContain("Usar crédito disponível");
  });

  it("mantém só os campos permitidos no histórico local, isolado por loja e removível",()=>{
    const data=new Map<string,string>();
    vi.stubGlobal("localStorage",{
      getItem:(key:string)=>data.get(key)??null,
      setItem:(key:string,value:string)=>data.set(key,value),
      removeItem:(key:string)=>data.delete(key),
    });
    const order={id:item.id,total:4900,at:Date.now(),phone:"51999999999",document:"12345678909"};
    expect(saveDetails("a",{orders:[order]})).toBe(true);
    expect(readDetails("a").orders).toEqual([{id:item.id,total:4900,at:order.at}]);
    expect(readDetails("b").orders).toEqual([]);
    expect(saveDetails("a",{orders:[]})).toBe(true);
    expect(data.size).toBe(0);
    data.set("cardapio:a","{bad}");
    expect(readDetails("a")).toEqual({orders:[]});
  });
});
