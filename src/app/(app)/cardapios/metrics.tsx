import { BusinessMetric, BusinessSummary } from "@/components/ui/business-workspace";
import { Link2, Percent, Repeat2, Star, ChartNoAxesCombined, ShoppingBag, Clock3, Receipt, CircleDollarSign } from "lucide-react";
import { moneyFood } from "@/lib/food";
import type { foodMetrics } from "@/server/food/service";

const muted="text-sm text-text-2";
export function FoodMetrics({metrics}:{metrics:Awaited<ReturnType<typeof foodMetrics>>}){
  const s=metrics.summary;
  const funnel=[
    ["Links criados",s.shares],["Abertos",s.opened],["Com pedido",s.ordered],["Com pagamento",s.conversions],
  ] as const;
  return <div className="space-y-4">
    <BusinessSummary>
      <BusinessMetric label="Pedidos recebidos" icon={ShoppingBag} value={metrics.summary.orders}/>
      <BusinessMetric label="Valor recebido" icon={CircleDollarSign} value={moneyFood(Math.round(metrics.summary.revenue))}/>
      <BusinessMetric label="Ticket médio" icon={Receipt} value={moneyFood(Math.round(metrics.summary.average))}/>
      <BusinessMetric label="Tempo médio de preparo" icon={Clock3} value={Math.round(metrics.summary.prepared)+" min"}/>
    </BusinessSummary>
    <div className="grid gap-4 lg:grid-cols-2">
      <section className="grid gap-3 rounded-xl border p-4">
        <h3 className="flex items-center gap-2 font-semibold"><Link2 size={17} className="text-brand-text" aria-hidden/>Conversão dos links</h3>
        {funnel.map(([label,n])=><div key={label} className="grid gap-1">
          <div className="flex justify-between gap-3 text-sm"><span>{label}</span><strong>{n}</strong></div>
          <div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{width:s.shares?Math.min(100,100*n/s.shares)+"%":"0%"}}/></div>
        </div>)}
        <p className={muted}>{s.recovered} com pagamento após o lembrete de sacola.</p>
      </section>
      <section className="rounded-xl border p-4">
        <h3 className="flex items-center gap-2 font-semibold"><Percent size={17} className="text-brand-text" aria-hidden/>Margem e relacionamento</h3>
        <dl className="mt-2 divide-y text-sm">
          <div className="flex justify-between gap-3 py-2"><dt>Margem estimada</dt><dd className="font-semibold">{s.costed?moneyFood(s.margin):"Sem custo informado"}</dd></div>
          <div className="flex justify-between gap-3 py-2"><dt>Descontos concedidos</dt><dd className="font-semibold">{moneyFood(s.discounts)}</dd></div>
          <div className="flex justify-between gap-3 py-2"><dt className="flex items-center gap-1"><Repeat2 size={15}/>Clientes recorrentes</dt><dd className="font-semibold">{s.repeat}</dd></div>
          <div className="flex justify-between gap-3 py-2"><dt className="flex items-center gap-1"><Star size={15}/>Avaliações ({s.reviews})</dt><dd className="font-semibold">{s.reviews?s.stars.toLocaleString("pt-BR",{maximumFractionDigits:1})+" de 5":"Sem avaliações"}</dd></div>
        </dl>
        <p className={muted}>A margem considera {s.costed} pedidos pagos com o custo de todos os itens informado, sem a taxa de entrega.</p>
      </section>
    </div>
    <h3 className="flex items-center gap-2 font-semibold"><ChartNoAxesCombined size={17} aria-hidden/>Itens mais vendidos</h3>
    {metrics.items.length?<ul className="space-y-2">{metrics.items.map(item=><li className="grid gap-1" key={item.name}>
      <div className="flex justify-between text-sm"><span>{item.name}</span><strong>{item.qty}</strong></div>
      <div className="h-2 rounded-full bg-muted"><div className="h-2 rounded-full bg-primary" style={{width:item.qty/(metrics.items[0]?.qty??1)*100+"%"}}/></div>
    </li>)}</ul>:<p className={muted}>Nenhum item vendido no período.</p>}
  </div>;
}
