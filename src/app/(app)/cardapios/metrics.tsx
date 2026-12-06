import { ChartNoAxesCombined } from "lucide-react";
import { moneyFood } from "@/lib/food";
import type { foodMetrics } from "@/server/food/service";

const muted="text-sm text-text-2";
export function FoodMetrics({metrics}:{metrics:Awaited<ReturnType<typeof foodMetrics>>}){
  return <div className="space-y-4">
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {[["Pedidos recebidos",String(metrics.summary.orders)],["Valor recebido",moneyFood(Math.round(metrics.summary.revenue))],
        ["Ticket médio",moneyFood(Math.round(metrics.summary.average))],["Tempo médio de preparo",Math.round(metrics.summary.prepared)+" min"]].map(([label,value])=>
          <div className="rounded-xl border bg-muted p-3" key={label}><p className={muted}>{label}</p><strong className="text-xl">{value}</strong></div>)}
    </div>
    <h3 className="flex items-center gap-2 font-semibold"><ChartNoAxesCombined size={17} aria-hidden/>Itens mais vendidos</h3>
    {metrics.items.length?<ul className="space-y-2">{metrics.items.map(item=><li className="grid gap-1" key={item.name}>
      <div className="flex justify-between text-sm"><span>{item.name}</span><strong>{item.qty}</strong></div>
      <div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{width:item.qty/(metrics.items[0]?.qty??1)*100+"%"}}/></div>
    </li>)}</ul>:<p className={muted}>Nenhum item vendido no período.</p>}
  </div>;
}
