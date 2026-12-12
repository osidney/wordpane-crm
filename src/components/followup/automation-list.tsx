"use client";

import { StageBadge } from "@/components/pipeline/stage-badge";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowUpRight, Plus, Workflow } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { RecordStatus } from "@/components/ui/record-status";
import { cn } from "@/lib/utils";
import { followupField, followupLabel } from "./step-fields";
import type { FollowupRule, FollowupStage } from "./types";

export function FollowupAutomationList({stages,rules,listHref,funnelId,canCreate}:{
  stages:FollowupStage[];rules:FollowupRule[];listHref:string;funnelId:string;canCreate:boolean;
}) {
  const router=useRouter();
  const funnels=Array.from(new Map(stages.map(stage=>[stage.funnelId,stage.funnel])));
  const rulesByStage=new Map(rules.map(rule=>[rule.stage_id,rule]));
  const inventory=stages.filter(stage=>(!funnelId||stage.funnelId===funnelId)&&rulesByStage.has(stage.id));
  const stageHref=(id:string)=>listHref+"&etapa="+encodeURIComponent(id);

  function changeFilter(id:string) {
    const params=new URLSearchParams(listHref.split("?")[1]);
    if (id) params.set("funil",id);
    else params.delete("funil");
    router.replace("/follow-up?"+params.toString(),{scroll:false});
  }

  return <div className="space-y-4">
    <div className="flex justify-end">
      <Link href="/settings/modules/followup" className={buttonVariants({variant:"ghost",size:"sm"})}>
        Configurações do módulo <ArrowUpRight size={14} aria-hidden/>
      </Link>
    </div>
    <section aria-labelledby="followup-inventory-title" className="overflow-hidden rounded-xl border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Workflow size={19} aria-hidden className="text-brand-text" />
          <h2 id="followup-inventory-title" className="text-base font-bold tracking-tight">Automações de follow-up</h2>
          <span className="wp-count">{rules.length}</span>
        </div>
        {canCreate
          ? <Link href={listHref+"&nova=1"} className={buttonVariants({size:"sm"})}>
              <Plus size={16} aria-hidden/> Nova automação
            </Link>
          : <Button type="button" size="sm" disabled><Plus size={16} aria-hidden/> Nova automação</Button>}
      </header>
      <div className="space-y-3 p-4">
        {rules.length>0 && <label className={cn(followupLabel,"max-w-xs")}>Filtrar automações por funil
          <select className={followupField} value={funnelId} onChange={event=>changeFilter(event.target.value)}>
            <option value="">Todos os funis</option>
            {funnels.map(([id,name])=><option key={id} value={id}>{name}</option>)}
          </select>
        </label>}
        {inventory.length>0 ? <ul className="divide-y rounded-xl border">
          {inventory.map(item=>{
            const automation=rulesByStage.get(item.id)!;
            return <li key={automation.id}>
              <Link aria-label={"Editar automação "+automation.name} href={stageHref(item.id)} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg p-3 text-left hover:bg-subtle focus-visible:outline focus-visible:outline-ring">
                <span className="min-w-0">
                  <span className="block break-words text-sm font-semibold">{automation.name}</span>
                  <span className="mt-1 block break-words text-xs text-text-2">{item.funnel} · <StageBadge name={item.name} color={item.color} /></span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <RecordStatus tone={automation.active?"active":"neutral"}>{automation.active?"Ativa":"Desativada"}</RecordStatus>
                  <ArrowUpRight size={15} className="text-text-2" aria-hidden/>
                </span>
              </Link>
            </li>;
          })}
        </ul> : <p className="text-sm text-text-2">{funnelId?"Nenhuma automação neste funil.":"Nenhuma automação cadastrada. Crie uma para uma etapa aberta do funil."}</p>}
        {stages.length>0 && !canCreate && <p className="text-xs text-text-2">Todas as etapas abertas já têm uma automação. Selecione uma para editar.</p>}
      </div>
    </section>
  </div>;
}
