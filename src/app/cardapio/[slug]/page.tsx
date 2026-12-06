import { notFound } from "next/navigation";
import { z } from "zod";
import { foodCatalog, publishedShop } from "@/server/food/service";
import { getFoodPrefill } from "@/server/food/cart";
import { FoodStore } from "./store";

export const dynamic="force-dynamic";
export async function generateMetadata({params}:{params:Promise<{slug:string}>}){
  const shop=await publishedShop((await params).slug);
  return {title:shop?.name??"Cardápio",description:shop?.description};
}
export default async function Menu({params,searchParams}:{params:Promise<{slug:string}>;searchParams:Promise<{carrinho?:string}>}){
  const [{slug},{carrinho}]=await Promise.all([params,searchParams]);
  const shop=await publishedShop(slug);
  if(!shop)notFound();
  const prefill=z.uuid().safeParse(carrinho);
  const [{menu,delivery},initial]=await Promise.all([foodCatalog(shop.id),prefill.success?getFoodPrefill(shop.id,prefill.data):null]);
  return <FoodStore shop={{slug,name:shop.name,description:shop.description,phone:shop.phone,logo:shop.logo,pickupAddress:shop.pickupAddress,timezone:shop.timezone,paused:shop.paused,pickup:shop.pickup,
    onsite:shop.onsite,pix:!!shop.pix,prep:shop.prep,opens:shop.opens,closes:shop.closes,scheduled:shop.scheduled}}
    menu={menu} delivery={!!delivery.length} initial={initial} cartId={initial?prefill.data:undefined}/>;
}
