import Link from "next/link";
import { Bike, ChefHat, Clock3, Inbox, MessagesSquare, TriangleAlert } from "lucide-react";
import { ActionForm } from "@/components/automation/action-form";
import { buttonVariants } from "@/components/ui/button";
import { RecordStatus } from "@/components/ui/record-status";
import { foodKinds, foodSources, foodStates, moneyFood, payStates } from "@/lib/food";
import { nextFoodStates, type Order, type Shop } from "@/server/food/service";
import { manageFood } from "./actions";
import { PrintTicket } from "./kitchen-controls";

export function serviceLabel(o:Order){
  return foodKinds[o.fulfillment]+(o.fulfillment==="table"&&o.tableNumber?" "+o.tableNumber:"");
}

export function dueLabel(o:Order,now:number) {
  const diff=Date.parse(o.scheduled??o.estimate)-now;
  const minutes=Math.ceil(Math.abs(diff)/60000);
  const duration=minutes>=60?Math.floor(minutes/60)+" h "+String(minutes%60).padStart(2,"0")+" min":minutes+" min";
  return { late:diff<0, text:diff<0?"Atraso de "+duration:diff===0?"Prazo agora":"Faltam "+duration };
}

const paymentLabel=(o:Order)=>payStates[o.payState as keyof typeof payStates]??"A conferir";

export function receiptText(o:Order,shop:Shop,date:Intl.DateTimeFormat,rider?:string){
  return [
    shop.name, "PEDIDO #"+o.number, o.buyer+" · "+serviceLabel(o),
    foodSources[o.source]+" · "+foodStates[o.state],
    (o.scheduled?"Agendado":"Previsão")+" · "+date.format(new Date(o.scheduled??o.estimate)),
    o.address, rider?"Entregador · "+rider:"", "--------------------------",
    ...o.lines.flatMap(line=>[
      line.qty+" × "+line.name+(line.size?" · "+line.size:"")+"  "+moneyFood(line.cents*line.qty),
      ...line.extras.map(extra=>"  + "+extra), line.note?"  Obs. "+line.note:"",
    ]),
    o.notes?"Obs. "+o.notes:"","--------------------------",
    o.fee?"Entrega  "+moneyFood(o.fee):"",o.discount?"Desconto  −"+moneyFood(o.discount):"",
    "TOTAL  "+moneyFood(o.total),paymentLabel(o),"Comanda sem valor fiscal",
  ].filter(Boolean).join("\n");
}

export function kitchenStep(o:Order,now:number) {
  if(o.command&&o.commandAt&&now-Date.parse(o.commandAt)<60_000) return;
  const next=nextFoodStates(o).find(state=>state!=="cancelled");
  if(!next||next==="completed"&&o.payState==="onsite") return;
  const label=next==="preparing"?(o.source==="ifood"?"Iniciar preparo":"Aceitar e preparar"):
    next==="ready"?"Marcar como pronto":next==="dispatched"?"Despachar":
    o.fulfillment==="pickup"?"Confirmar retirada":o.fulfillment==="table"?"Concluir atendimento":"Confirmar entrega";
  return {next,label};
}

const lanes=[
  {key:"new",title:"Novos",icon:Inbox},
  {key:"preparing",title:"Em preparo",icon:ChefHat},
  {key:"ready",title:"Expedição",icon:Bike},
] as const;

export function KitchenLanes({shop,orders,when,detail,assignments,write,inbox}:{
  shop:Shop;orders:Order[];when:Intl.DateTimeFormat;detail:(id:string)=>string;
  assignments:Map<string,{id:string;name:string}>;write:boolean;inbox:boolean;
}) {
  const now=Date.now();
  return <div className="grid min-w-0 gap-3 lg:grid-cols-3">
    {lanes.map(({key,title,icon:Icon})=>{
      const queue=orders.filter(o=>o.state===key||key==="ready"&&o.state==="dispatched");
      return <section key={key} className="min-w-0 rounded-2xl border bg-subtle p-2.5">
        <h3 className="mb-2 flex items-center gap-2 px-1 py-1 text-sm font-semibold">
          <Icon size={17} className="text-brand-text" aria-hidden/>{title}
          <span className="ml-auto rounded-lg bg-brand-tint px-2 py-1 text-xs tabular-nums text-brand-text">{queue.length}</span>
        </h3>
        {!queue.length&&<p className="rounded-xl border border-dashed px-2 py-6 text-center text-sm text-text-2">Sem pedidos nesta etapa</p>}
        <ul className="space-y-3">{queue.map(o=>{
          const step=kitchenStep(o,now),due=dueLabel(o,now),rider=assignments.get(o.id)?.name;
          const href=detail(o.id);
          return <li key={o.id} className={"grid min-w-0 gap-3 rounded-xl border bg-card p-3 text-sm shadow-sm [overflow-wrap:anywhere] "+
            (due.late?"border-danger-text":key==="new"?"border-brand-text":"")}>
            <div>
              <div className="flex flex-wrap items-center justify-between gap-1">
                <Link href={href} prefetch={false} className="font-bold hover:text-brand-text hover:underline">#{o.number} · {o.buyer}</Link>
                <RecordStatus tone={o.payState==="paid"?"active":"attention"}>{paymentLabel(o)}</RecordStatus>
              </div>
              <p className="mt-1 text-xs text-text-2">{foodSources[o.source]} · {serviceLabel(o)}{rider?" · "+rider:""}</p>
            </div>
            <div className={"flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums "+(due.late?"font-semibold text-danger-text":"text-text-2")}>
              {due.late?<TriangleAlert size={14}/>:<Clock3 size={14}/>} {due.text}
              <span>{o.scheduled?"Agendado":"Previsão"} · {when.format(new Date(o.scheduled??o.estimate))}</span>
            </div>
            <ul className="space-y-2">{o.lines.map((line,i)=><li key={i}>
              <div className="flex justify-between gap-2"><span>{line.qty} × {line.name}{line.size?" · "+line.size:""}</span>
                <span className="shrink-0 text-xs text-text-2">{moneyFood(line.qty*line.cents)}</span></div>
              {!!line.extras.length&&<p className="text-xs text-text-2">{line.extras.join(" · ")}</p>}
              {line.note&&<p className="text-xs font-semibold text-warning-text">{line.note}</p>}
            </li>)}</ul>
            {o.notes&&<p className="rounded-lg bg-warning-tint p-2 text-xs font-semibold text-warning-text">{o.notes}</p>}
            <div className="space-y-1 border-t border-dashed pt-2">
              {!!o.fee&&<div className="flex justify-between text-xs text-text-2">Entrega<span>{moneyFood(o.fee)}</span></div>}
              {!!o.discount&&<div className="flex justify-between text-xs text-brand-text">Desconto<span>−{moneyFood(o.discount)}</span></div>}
              <div className="flex justify-between gap-2 font-bold"><span className="text-brand-text">{foodStates[o.state]}</span><span>{moneyFood(o.total)}</span></div>
            </div>
            {write&&step&&<div className="[&_button]:h-auto [&_button]:min-h-10 [&_button]:w-full [&_button]:whitespace-normal">
              <ActionForm action={manageFood.bind(null,shop.id,o.source==="ifood"?"ifoodCommand":"transition")} label={step.label}>
                <input type="hidden" name="order" value={o.id}/><input type="hidden" name="next" value={step.next}/>
              </ActionForm>
            </div>}
            {write&&!step&&<p className="text-xs text-text-2">{o.source==="ifood"?"Aguardando atualização do iFood.":"Confirme o recebimento nos detalhes para concluir."}</p>}
            <div className="flex flex-wrap items-center gap-1.5">
              <Link className="mr-auto text-xs font-semibold text-brand-text hover:underline" prefetch={false} href={href}>{o.fulfillment==="delivery"&&o.owner==="store"&&!rider&&o.state!=="dispatched"&&write?"Detalhes e entregador":"Ver detalhes"}</Link>
              {inbox&&o.conversation&&<Link className={buttonVariants({variant:"outline",size:"sm"})} aria-label="Ver conversa" href={"/inbox?conversation="+encodeURIComponent(o.conversation)}><MessagesSquare size={15}/></Link>}
              <PrintTicket number={o.number} text={receiptText(o,shop,when,rider)}/>
            </div>
          </li>;
        })}</ul>
      </section>;
    })}
  </div>;
}
