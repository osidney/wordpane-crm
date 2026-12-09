"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { BusinessSection } from "@/components/ui/business-workspace";
import { followupField, followupLabel } from "./step-fields";
import type { FollowupStage } from "./types";

export function FollowupStageSelection({ stages, stage, listHref, funnelId }: {
  stages: FollowupStage[];
  stage?: FollowupStage;
  listHref: string;
  funnelId: string;
}) {
  const router = useRouter();
  const funnels = Array.from(new Map(stages.map(item => [item.funnelId, item.funnel])));
  const defaultFunnel = stage?.funnelId ?? (funnels.some(([id]) => id === funnelId) ? funnelId : funnels[0]?.[0] ?? "");
  const [funnel, setFunnel] = useState(defaultFunnel);
  const [target, setTarget] = useState(stage?.id ?? "");
  const targetStages = stages.filter(item => item.funnelId === funnel);
  const targetStage = targetStages.find(item => item.id === target);

  return <div className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <h2 className="text-lg font-bold">Construtor de follow-up</h2>
      <Link href={listHref} className={buttonVariants({ variant: "outline", size: "sm" })}>
        <ArrowLeft size={15} aria-hidden/> Voltar às automações
      </Link>
    </div>
    <BusinessSection title="Nova automação">
      {stages.length ? <form aria-label="Nova automação" className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]"
        onSubmit={event => {
          event.preventDefault();
          if (targetStage && targetStage.id !== stage?.id) {
            router.replace(listHref + "&nova=1&etapa=" + encodeURIComponent(targetStage.id), { scroll: false });
          }
        }}>
        <label className={followupLabel}>Funil da nova automação
          <select className={followupField} value={funnel} disabled={!!stage} onChange={event => {
            setFunnel(event.target.value);
            setTarget("");
          }} required>
            {funnels.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className={followupLabel}>Etapa da nova automação
          <select className={followupField} value={target} disabled={!!stage} onChange={event => setTarget(event.target.value)} required>
            <option value="">Selecione uma etapa</option>
            {targetStages.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        {stage ? <Link href={listHref + "&nova=1"} replace className={buttonVariants({ variant: "outline", size: "sm", className: "justify-self-start" })}>
          Alterar seleção
        </Link> : <Button type="submit" size="sm" className="justify-self-start" disabled={!targetStage}>
          Configurar automação
        </Button>}
      </form> : <p className="text-sm text-text-2">Nenhuma etapa aberta está disponível para uma nova automação.</p>}
    </BusinessSection>
  </div>;
}
