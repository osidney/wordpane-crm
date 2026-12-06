import { getSql } from "@/lib/db";
import { cartSchema, priceFoodCart, FoodError, type Cart } from "@/lib/food";
import { getEnv } from "@/lib/env";
import { foodCatalog, foodShops } from "./service";
import { verticalActive } from "@/server/verticals/access";

export async function getFoodPrefill(shop:string,id:string):Promise<Cart|null>{
  const [row]=await getSql()<{items:string}[]>`select items::text from food_cart where shop_id=${shop} and id=${id} and expires_at>now()`;
  return row?cartSchema.parse(JSON.parse(row.items)):null;
}
export async function botMenu(org:string){
  if(!await verticalActive(org,"food"))return [];
  const shops=(await foodShops(org)).filter(store=>store.published).slice(0,15);
  return shops.map(store=>({id:store.id,name:store.name,paused:store.paused,url:new URL("/cardapio/"+store.slug,getEnv().APP_BASE_URL).href}));
}
export async function draftFoodCart(org:string,shop:string,conversation:string,items:Cart){
  const available=(await botMenu(org)).find(item=>item.id===shop);
  if(!available||available.paused)throw new FoodError("Loja indisponível.");
  const {menu}=await foodCatalog(shop);
  const {subtotal}=priceFoodCart(items,menu);
  const [row]=await getSql()<{id:string}[]>`insert into food_cart(organization_id,shop_id,conversation_id,items)
    select ${org},s.id,t.id,${JSON.stringify(items)}::text::jsonb
    from food_shop s join conversation t on t.organization_id=s.organization_id
    where s.organization_id=${org} and s.id=${shop} and s.published and not s.paused and t.id=${conversation}
      and t.channel='whatsapp' and t.ai_enabled and not t.archived and not t.is_test and t.handoff_at is null
    returning id`;
  if(!row) throw new FoodError("Carrinho indisponível para esta conversa.");
  const url=new URL(available.url);
  url.searchParams.set("carrinho",row.id);
  return {url:url.href,subtotal,requiresCustomerConfirmation:true};
}
