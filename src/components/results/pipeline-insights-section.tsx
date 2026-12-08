"use client";

import Link from "next/link";
import { useState } from "react";
import { Clock3, Sparkles } from "lucide-react";
import type { PipelineInsightsDto } from "@/server/analytics/pipeline-insights";
import { BarChart } from "./bar-chart";
import { ReportPanel, Section } from "./section";
import { StatCard } from "./stat-card";

const windowLabels={overdue:"Próxima ação vencida",unscheduled:"Sem próxima ação com prazo"} as const;
const stateLabels={pending:"Pendente",applied:"Aplicada",dismissed:"Dispensada"} as const;
const leadLink=(id:string)=>"/pipeline?"+new URLSearchParams({oferta:id});
export function PipelineInsightsSection({data,loading,error}:{data:PipelineInsightsDto|null;loading:boolean;error?:string|null}) {
  const [filter,setFilter]=useState<"overdue"|"unscheduled"|null>(null);
  const [aiFilter,setAiFilter]=useState<"pending"|"applied"|"dismissed"|null>(null);
  const snapshot=data?.snapshot;
  const ai=data?.ai;
  return <Section title="Acompanhamento do funil" hint="Carteira aberta hoje e decisões da IA no período selecionado."
    loading={loading} error={error} hasData={!!data}>
    {snapshot&&ai&&<div className="grid gap-4">
      <div className="grid gap-2 sm:grid-cols-3">
        <StatCard label="Negociações abertas" value={String(snapshot.total)}/>
        <button type="button" className="text-left" aria-pressed={filter==="overdue"} onClick={()=>setFilter(filter==="overdue"?null:"overdue")}>
          <StatCard label="Próxima ação vencida" value={String(snapshot.overdue)}/>
        </button>
        <button type="button" className="text-left" aria-pressed={filter==="unscheduled"} onClick={()=>setFilter(filter==="unscheduled"?null:"unscheduled")}>
          <StatCard label="Sem próxima ação com prazo" value={String(snapshot.unscheduled)}/>
        </button>
      </div>
      {data?.recovery && <ReportPanel title="Retomadas comerciais" icon={Sparkles}>
        <div className="grid gap-2 sm:grid-cols-3">
          <StatCard label="Negociações retomadas" value={String(data.recovery.followed)}/>
          {data.recovery.financial && <>
            <StatCard label="Cobranças confirmadas" value={String(data.recovery.paid)}/>
            <StatCard label="Valor confirmado" value={new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(data.recovery.cents/100)}/>
          </>}
        </div>
        <p className="mt-3 text-xs text-text-2">As negociações contam após o envio da resposta. Os valores mostram cobranças vinculadas confirmadas no período, após uma retomada.</p>
      </ReportPanel>}
      <div className="grid gap-4 lg:grid-cols-2">
        <ReportPanel title="Tempo atual por etapa" icon={Clock3}>
          <p className="mb-3 text-xs text-text-2">Mediana em dias. O P90 indica o tempo que 90% das negociações ainda abertas não ultrapassam.</p>
          <BarChart items={snapshot.stages.map(stage=>({key:stage.stageId,label:stage.funnel+" · "+stage.stage+" · P90 "+stage.p90Days+" d · "+stage.total+" negócios",count:stage.medianDays}))}/>
        </ReportPanel>
        <ReportPanel title={filter ? windowLabels[filter] : "Negociações para revisar"} icon={Clock3}>
          <div className="max-h-72 space-y-2 overflow-auto">
            {snapshot.records.filter(row=>!filter||row.kind===filter).map(row=><Link key={row.id} href={leadLink(row.id)}
              className="flex flex-wrap justify-between gap-2 rounded-lg border bg-subtle px-3 py-2 text-sm hover:bg-accent">
              <span className="font-medium">{row.name}</span><span className="text-xs text-text-2">{row.stage} · {windowLabels[row.kind]} · {row.days} d</span>
            </Link>)}
            {!snapshot.records.some(row=>!filter||row.kind===filter)&&<p className="text-sm text-text-2">Nenhuma negociação na amostra.</p>}
          </div>
          {snapshot.overdue+snapshot.unscheduled>snapshot.records.length&&<p className="mt-2 text-xs text-text-2">Amostra de até 50 registros. Os cartões mostram os totais.</p>}
        </ReportPanel>
      </div>
      <ReportPanel title="Sugestões da IA no funil" icon={Sparkles}>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Recebidas" value={String(ai.current.received)} compare={{current:ai.current.received,previous:ai.previous.received}}/>
          {(["applied","dismissed","pending"] as const).map(key=><button type="button" className="text-left" key={key}
            aria-pressed={aiFilter===key} onClick={()=>setAiFilter(aiFilter===key?null:key)}>
            <StatCard label={stateLabels[key]} value={String(key==="pending"?ai.pending:ai.current[key])}
              compare={key==="pending"?undefined:{current:ai.current[key],previous:ai.previous[key]}}/>
          </button>)}
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <h4 className="mb-2 text-sm font-semibold">Sugestões por semana de criação</h4>
            <BarChart items={ai.series.map(row=>({key:row.week,label:row.week.split("-").reverse().join("/")+" · "+row.applied+" aplicadas · "+row.dismissed+" dispensadas",count:row.received}))}/>
          </div>
          <div className="max-h-64 space-y-2 overflow-auto">
            {ai.records.filter(row=>!aiFilter||aiFilter===row.state).map((row,index)=><Link href={leadLink(row.id)}
              key={row.id+row.date+index} className="flex flex-wrap justify-between gap-2 rounded-lg border bg-subtle px-3 py-2 text-sm hover:bg-accent">
              <span className="font-medium">{row.name}</span><span className="text-xs text-text-2">{row.stage} · {stateLabels[row.state]}</span>
            </Link>)}
            {!ai.records.some(row=>!aiFilter||aiFilter===row.state)&&<p className="text-sm text-text-2">Nenhuma sugestão nesta lista.</p>}
          </div>
        </div>
        <p className="mt-3 text-xs text-text-2">Aplicadas e dispensadas até o fim de cada período. Pendentes refletem a fila atual. A lista mostra até 40 sugestões.</p>
      </ReportPanel>
    </div>}
  </Section>;
}
