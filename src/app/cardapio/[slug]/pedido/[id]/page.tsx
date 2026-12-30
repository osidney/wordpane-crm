import { notFound } from "next/navigation";
import { ArrowLeft, Check, Clock3, ListChecks, MessageCircle, RotateCcw, X } from "lucide-react";
import { z } from "zod";
import { foodKinds,foodStates,moneyFood,payStates } from "@/lib/food";
import { findFoodOrder,orderEvents,publishedShop } from "@/server/food/service";
import { Cover, storeTheme } from "../../cover";
import { foodDate, orderTrail } from "../../portal";
import { FoodRating, FoodPayment, RefreshFoodOrder } from "./payment";
import s from "../../delivery.module.css";

export const dynamic="force-dynamic";
export const metadata={title:"Acompanhar pedido",robots:{index:false,follow:false},referrer:"no-referrer"};

export default async function Tracking({params}:{params:Promise<{slug:string;id:string}>}){
  const {slug,id}=await params;
  if(!z.uuid().safeParse(id).success)notFound();
  const shop=await publishedShop(slug);
  if(!shop)notFound();
  const order=await findFoodOrder(shop.id,id);
  if(!order)notFound();
  const events=await orderEvents(shop,id);
  const steps=orderTrail(order,events);
  const closed=order.state==="completed"||order.state==="cancelled";
  const menu="/cardapio/"+slug;
  const date=(at:string)=>foodDate(at,shop.timezone);
  const rewards=[order.earned&&moneyFood(order.earned)+" de volta",order.points&&order.points+" pontos"].filter(Boolean).join(" e ");
  return <main className={s.page} style={storeTheme(shop.brand)}>
    {!closed&&<RefreshFoodOrder/>}
    <div className={s.layout}>
      <section className={s.box}>
        <Cover shop={shop}/>
        <div className={s.pad}>
          <div className={s.split}>
            <h2>Pedido #{order.number}</h2>
            <span className={order.state==="awaiting"||order.state==="cancelled"?s.warning:s.pill}>
              {order.state==="new"?"Recebido":foodStates[order.state]}
            </span>
          </div>
          <ul>{order.lines.map((line,index)=><li key={index} className={s.line}>
            <div className={s.info}><b>{line.qty} × {line.name}</b>
              <small>{[line.size,...line.extras].filter(Boolean).join(" · ")}</small>
            </div>
            <strong>{moneyFood(line.qty*line.cents)}</strong>
          </li>)}</ul>
          <div className={s.split}><span>Subtotal</span><span>{moneyFood(order.subtotal)}</span></div>
          {order.fulfillment==="delivery"&&<div className={s.split}><span>Entrega</span><span>{moneyFood(order.fee)}</span></div>}
          {!!order.discount&&<div className={s.split}><span>Desconto</span><span>− {moneyFood(order.discount)}</span></div>}
          <div className={s.total}><strong>Total</strong><strong>{moneyFood(order.total)}</strong></div>
          <div className={s.split}>
            <span>{order.payment==="pix"?"Pix":order.payment==="card"?"Cartão":"Pagamento no local"}</span>
            <b>{order.payState==="onsite"?"A pagar":payStates[order.payState as keyof typeof payStates]}</b>
          </div>
          <p className={s.callout}>
            {foodKinds[order.fulfillment]} {order.tableNumber}
            {order.fulfillment==="pickup"&&shop.pickupAddress&&" · "+shop.pickupAddress}
            {!closed&&" · "+(order.scheduled?"Agendado para ":"Previsão em ")+date(order.scheduled??order.estimate)}
          </p>
          <div className={s.split}>
            <a className={s.link} href={menu}><ArrowLeft size={16}/>Voltar ao cardápio</a>
            {shop.phone&&<a className={s.link} href={"https://wa.me/55"+shop.phone} target="_blank" rel="noopener noreferrer">
              <MessageCircle size={16}/>Falar com a loja
            </a>}
          </div>
        </div>
      </section>
      <aside className={s.stack}>
        {order.state==="awaiting"&&(order.payment==="pix"||order.payment==="card")&&<FoodPayment key={id} method={order.payment} slug={slug} id={id}/>}
        <section className={s.box}>
          <header className={s.heading}><span className={s.icon}><ListChecks size={21}/></span>
            <h2>Acompanhar pedido</h2>
          </header>
          <div className={s.pad}>
            <ol className={s.trail} aria-live="polite">
              {steps.map(step=><li key={step.name} data-state={step.cancelled?"cancelled":step.done?"done":"pending"}>
                <span>{step.cancelled?<X size={16}/>:step.done?<Check size={16}/>:<Clock3 size={16}/>}</span>
                <div>{step.name}{step.at&&<small>{date(step.at)}</small>}</div>
              </li>)}
            </ol>
            {!closed&&<small>A atualização é automática. Guarde o link privado para acompanhar seu pedido.</small>}
            {order.state==="completed"&&<>
              {rewards&&order.payState==="paid"&&<div className={s.stack}>
                <p className={s.reward}>Você ganhou {rewards} neste pedido.</p>
                {(order.balance??0)>0&&<a className={s.link} href={menu+"?credito="+id}>
                  Usar crédito disponível · {moneyFood(order.balance!)}
                </a>}
              </div>}
              {order.lines.some(line=>line.cartItem)&&<a className={s.primary} href={menu+"?repetir="+id}>
                <RotateCcw size={17}/>Pedir de novo
              </a>}
              {order.rating?<p className={s.reward}>Obrigado pela avaliação!</p>:<FoodRating key={id} slug={slug} id={id}/>}
            </>}
          </div>
        </section>
      </aside>
    </div>
  </main>;
}
