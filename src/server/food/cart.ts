import { getSql } from "@/lib/db";
import { z } from "zod";
import { cartSchema, priceFoodCart, FoodError, type Cart } from "@/lib/food";
import { getEnv } from "@/lib/env";
import { foodCatalog, foodShops } from "./service";
import { verticalActive } from "@/server/verticals/access";

export async function getFoodPrefill(shop:string,id:string):Promise<Cart|null>{
  const [row]=await getSql()<{items:string}[]>`select items::text from food_cart where shop_id=${shop} and id=${id} and expires_at>now()`;
  return row?cartSchema.safeParse(JSON.parse(row.items)).data??null:null;
}
export async function botMenu(org:string){
  if(!await verticalActive(org,"food"))return [];
  const shops=(await foodShops(org)).filter(store=>store.published).slice(0,15);
  return shops.map(store=>({id:store.id,name:store.name,paused:store.paused,aiOrders:!!store.aiOrders,url:new URL("/cardapio/"+store.slug,getEnv().APP_BASE_URL).href}));
}
export async function draftFoodCart(org:string,shop:string,conversation:string,items:Cart){
  const available=(await botMenu(org)).find(item=>item.id===shop);
  if(!available?.aiOrders||available.paused)throw new FoodError("Loja indisponível.");
  const {menu}=await foodCatalog(shop);
  const {subtotal}=priceFoodCart(items,menu);
  const [row]=await getSql()<{id:string}[]>`insert into food_cart(organization_id,shop_id,conversation_id,items)
    select ${org},s.id,t.id,${JSON.stringify(items)}::text::jsonb
    from food_shop s join conversation t on t.organization_id=s.organization_id
    where s.organization_id=${org} and s.id=${shop} and s.published and not s.paused and t.id=${conversation}
      and s.ai_orders and exists(select 1 from contact p where p.organization_id=t.organization_id and p.id=t.contact_id and p.wa_identity not like '%@g.us' and p.archived_at is null)
      and t.channel='whatsapp' and t.ai_enabled and not t.archived and not t.is_test and t.handoff_at is null
    returning id`;
  if(!row) throw new FoodError("Carrinho indisponível para esta conversa.");
  const url=new URL(available.url);
  url.searchParams.set("carrinho",row.id);
  return {url:url.href,subtotal,requiresCustomerConfirmation:true};
}

export async function createFoodShare(org:string,shop:string,conversation:string,mode:"menu"|"selection"|"cart",items:Cart,selection:string[],userId:string,expected?:number){
  if(!await verticalActive(org,"food")) throw new FoodError("Cardápio indisponível.");
  const store=(await foodShops(org)).find(s=>s.id===shop&&s.published);
  if(!store||store.paused&&mode==="cart") throw new FoodError("Loja indisponível.");
  const {menu}=await foodCatalog(shop);
  const picks=mode==="selection"?z.array(z.uuid()).min(1).max(30).parse(selection):[];
  if(picks.some(id=>!menu.some(p=>p.id===id))) throw new FoodError("A seleção contém um item indisponível.");
  const cart=mode==="cart"?cartSchema.parse(items):[];
  const subtotal=cart.length?priceFoodCart(cart,menu).subtotal:0;
  if(expected!==undefined&&expected!==subtotal)throw new FoodError("O preço mudou. Atualize o cardápio e revise a sacola.");
  const [row]=await getSql()<{id:string}[]>`insert into food_cart(organization_id,shop_id,conversation_id,items,selection,mode,sender)
    select ${org},s.id,c.id,${JSON.stringify(cart)}::text::jsonb,${JSON.stringify(picks)}::text::jsonb,${mode},${userId}
    from food_shop s join conversation c on c.organization_id=s.organization_id
    join contact p on p.organization_id=c.organization_id and p.id=c.contact_id and p.archived_at is null
    where s.organization_id=${org} and s.id=${shop} and s.published and c.id=${conversation}
      and not c.is_test and not c.archived and p.wa_identity not like '%@g.us' returning id`;
  if(!row) throw new FoodError("Essa conversa não está disponível para compartilhamento.");
  const url=new URL("/cardapio/"+store.slug,getEnv().APP_BASE_URL);
  url.searchParams.set("carrinho",row.id);
  return {id:row.id,url:url.href,subtotal,selected:menu.filter(p=>picks.includes(p.id))};
}

// Previews de mensagens e pré-carregamento do servidor não contam como abertura.
export async function openFoodShare(slug:string,id:string){
  await getSql()`update food_cart c set opened_at=now() from food_shop s
    join settings_module m on m.organization_id=s.organization_id and m.module='food'
    where c.id=${id} and c.shop_id=s.id and c.organization_id=s.organization_id and s.published and s.slug=${slug}
      and c.opened_at is null and c.expires_at>now()`;
}

export async function getFoodShare(shop:string,id:string){
  if(!z.uuid().safeParse(id).success)return null;
  const [row]=await getSql()<{items:string;selection:string;mode:string}[]>`
    select items::text,selection::text,mode from food_cart c where c.shop_id=${shop} and c.id=${id} and c.expires_at>now()
      and exists(select 1 from food_shop s where s.id=c.shop_id and s.organization_id=c.organization_id and s.published)`;
  return row?{mode:row.mode,items:row.mode==="cart"?cartSchema.parse(JSON.parse(row.items)):[],
    selection:z.array(z.uuid()).parse(JSON.parse(row.selection))}:null;
}
