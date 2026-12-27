import { BusinessMetric, BusinessSummary } from "@/components/ui/business-workspace";
import { ChartNoAxesCombined, ShoppingBag, Clock3, Receipt, CircleDollarSign } from "lucide-react";
import { moneyFood } from "@/lib/food";
import type { foodMetrics } from "@/server/food/service";

const muted="text-sm text-text-2";
export function FoodMetrics({metrics}:{metrics:Awaited<ReturnType<typeof foodMetrics>>}){
  return <div className="space-y-4">
    <BusinessSummary>
      <BusinessMetric label="Pedidos recebidos" icon={ShoppingBag} value={metrics.summary.orders}/>
      <BusinessMetric label="Valor recebido" icon={CircleDollarSign} value={moneyFood(Math.round(metrics.summary.revenue))}/>
      <BusinessMetric label="Ticket médio" icon={Receipt} value={moneyFood(Math.round(metrics.summary.average))}/>
      <BusinessMetric label="Tempo médio de preparo" icon={Clock3} value={Math.round(metrics.summary.prepared)+" min"}/>
    </BusinessSummary>
    <h3 className="flex items-center gap-2 font-semibold"><ChartNoAxesCombined size={17} aria-hidden/>Itens mais vendidos</h3>
    {metrics.items.length?<ul className="space-y-2">{metrics.items.map(item=><li className="grid gap-1" key={item.name}>
      <div className="flex justify-between text-sm"><span>{item.name}</span><strong>{item.qty}</strong></div>
      <div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{width:item.qty/(metrics.items[0]?.qty??1)*100+"%"}}/></div>
    </li>)}</ul>:<p className={muted}>Nenhum item vendido no período.</p>}
  </div>;
}
