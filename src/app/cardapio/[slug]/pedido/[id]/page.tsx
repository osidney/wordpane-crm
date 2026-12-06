import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { foodKinds,foodStates,moneyFood,payStates } from "@/lib/food";
import { findFoodOrder,publishedShop } from "@/server/food/service";
import { FoodPix,RefreshFoodOrder } from "./payment";
export const dynamic="force-dynamic";
export const metadata={title:"Acompanhar pedido",robots:{index:false,follow:false},referrer:"no-referrer"};

export default async function Tracking({params}:{params:Promise<{slug:string;id:string}>}){
  const {slug,id}=await params;
  if(!z.uuid().safeParse(id).success)notFound();
  const shop=await publishedShop(slug);
  if(!shop)notFound();
  const order=await findFoodOrder(shop.id,id);
  if(!order)notFound();
  const date=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:shop.timezone});
  return <main className="mx-auto min-h-screen max-w-xl space-y-4 p-4 sm:py-10">
    {order.state!=="completed"&&order.state!=="cancelled"&&<RefreshFoodOrder/>}
    <header className="crm-page-heading space-y-2">
      <p className="crm-band-muted text-sm">{shop.name}</p>
      <h1 className="text-3xl font-bold">Pedido #{order.number}</h1>
      <p>{foodStates[order.state]} · {foodKinds[order.fulfillment]}</p>
    </header>
    <section className="space-y-3 rounded-2xl border bg-card p-4"><h2 className="font-bold">Resumo do pedido</h2>
      {order.state!=="cancelled"&&order.state!=="completed"&&<p className="text-sm text-text-2">Previsão em {date.format(new Date(order.estimate))}</p>}
      <ul className="divide-y">{order.lines.map((line,index)=><li key={index} className="flex justify-between gap-3 py-2 text-sm">
        <span>{line.qty}× {line.name}{line.size?" · "+line.size:""}<small className="block text-text-2">{line.extras.join(", ")}</small></span>
        <strong>{moneyFood(line.qty*line.cents)}</strong>
      </li>)}</ul>
      {!!order.fee&&<p className="flex justify-between text-sm"><span>Entrega</span><span>{moneyFood(order.fee)}</span></p>}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"><strong>Total {moneyFood(order.total)}</strong><span className="text-sm">{payStates[order.payState as keyof typeof payStates]}</span></div>
    </section>
    {order.payment==="pix"&&order.state==="awaiting"&&<FoodPix slug={slug} id={id}/>}
    <Link className="inline-flex rounded-xl border bg-card px-4 py-2 text-sm font-semibold text-brand-text" href={"/cardapio/"+slug}>Voltar ao cardápio</Link>
  </main>;
}
