import { createHash } from "node:crypto";
import { notFound } from "next/navigation";
import { z } from "zod";
import { moneyFood } from "@/lib/food";
import { accepting, findFoodOrder, foodCatalog, publishedShop } from "@/server/food/service";
import { getFoodShare } from "@/server/food/cart";
import { FoodStore } from "./store";
import { repeatItems, repriceCart, tableFromLink } from "./portal";

export const dynamic="force-dynamic";
type Params={params:Promise<{slug:string}>};
type Query={carrinho?:string;mesa?:string;repetir?:string;credito?:string};

export async function generateMetadata({params}:Params){
  const shop=await publishedShop((await params).slug);
  return {title:shop?.name??"Cardápio",description:shop?.description,referrer:"no-referrer" as const};
}

export default async function Menu({params,searchParams}:Params & {searchParams:Promise<Query>}){
  const [{slug},query]=await Promise.all([params,searchParams]);
  const shop=await publishedShop(slug);
  if(!shop)notFound();
  const prefill=z.uuid().safeParse(query.carrinho);
  const last=z.uuid().safeParse(query.repetir??query.credito);
  const table=tableFromLink(query.mesa,shop.tables);
  const [{menu,delivery},share,previous]=await Promise.all([
    foodCatalog(shop.id),
    prefill.success?getFoodShare(shop.id,prefill.data):null,
    last.success&&!prefill.success?findFoodOrder(shop.id,last.data):null,
  ]);
  const completed=previous?.state==="completed"?previous:null;
  const rows=share?.items??(completed&&query.repetir?repeatItems(completed.lines):[]);
  const initial=repriceCart(rows,menu);
  const balance=completed?.balance??0;
  const credit=completed&&completed.payState==="paid"&&balance>0?{id:completed.id,value:balance,apply:!!query.credito}:undefined;
  const messages=[
    query.mesa&&!table&&"Mesa indisponível. Confira o QR Code com a equipe.",
    query.carrinho&&!share&&"O link compartilhado expirou ou está indisponível. Escolha os itens abaixo.",
    (query.repetir||query.credito)&&!completed&&"Pedido anterior indisponível.",
    completed&&query.repetir&&"Revise as opções e os preços atuais antes de confirmar.",
    completed&&query.credito&&!credit&&"Este pedido não tem crédito disponível.",
    credit?.apply&&"Até "+moneyFood(credit.value)+" de crédito para usar nesta compra. Informe o WhatsApp do pedido anterior.",
    initial.length<(completed&&query.repetir?completed.lines.length:rows.length)&&"Alguns itens mudaram e não foram incluídos. Selecione-os novamente.",
  ].filter(Boolean).join(" ");
  return <FoodStore key={[slug,prefill.data,table,completed?.id,query.repetir?"repeat":""].join("-")} shop={{
    storageKey:createHash("sha256").update(shop.id).digest("hex").slice(0,24),
    slug,name:shop.name,description:shop.description,phone:shop.phone,logo:shop.logo,pickupAddress:shop.pickupAddress,
    timezone:shop.timezone,paused:shop.paused,pickup:shop.pickup,onsite:shop.onsite,pix:!!shop.pix,prep:shop.prep,
    opens:shop.opens,closes:shop.closes,scheduled:shop.scheduled,open:accepting(shop,new Date()),
    delivery:delivery.length?{fee:Math.min(...delivery.map(zone=>zone.fee)),minutes:Math.min(...delivery.map(zone=>zone.minutes))}:undefined,
    brand:shop.brand,cover:shop.cover,tables:shop.tables,card:shop.card,cashback:shop.cashback,loyalty:shop.loyalty,
  }} menu={menu.map(({cost:_cost,...item})=>item)} initial={initial} messages={messages} table={table} credit={credit}
    selection={share?.selection??[]} cartId={share?prefill.data:undefined}/>;
}
