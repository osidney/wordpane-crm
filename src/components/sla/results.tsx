"use client";

import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import Link from "next/link";
import { AlarmClock, Bot, CheckCircle2, Clock3, Timer, UserRound } from "lucide-react";
import { useState } from "react";
import { BusinessMetric, BusinessSection, BusinessSummary } from "@/components/ui/business-workspace";
import { Button, buttonVariants } from "@/components/ui/button";
import { CHANNEL_LABEL, CHANNEL_ORDER, type Channel } from "@/lib/channels";
import type { slaReport } from "@/server/sla/report";

type Report = NonNullable<Awaited<ReturnType<typeof slaReport>>>;
const pageSize = 10;

function duration(seconds: number | null) {
  if (seconds === null) return "—";
  if (seconds < 60) return `${seconds} s`;
  return `${Math.floor(seconds / 60)} min`;
}

function percent(part: number, total: number) {
  return total ? new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 }).format(part / total) : "—";
}

export function SlaResults({ data, loading, error, telegram, channel, setChannel, funnels, funnel, setFunnel }: {
  data: Report | null;
  loading: boolean;
  error: string | null;
  telegram?: boolean;
  channel?: Channel;
  setChannel: (channel?: Channel) => void;
  funnels: { id: string; name: string }[];
  funnel: string;
  setFunnel: (id: string) => void;
}) {
  const [page, setPage] = useState(0);
  const last = Math.max(0, Math.ceil((data?.ranking.length ?? 0) / pageSize) - 1);
  const current = Math.min(page, last);
  return (
    <div className="space-y-4">
      <BusinessSection title="SLA de atendimento" actions={
        <div className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="sla-channel">Canal</label>
          <select id="sla-channel" value={channel ?? ""} className="max-w-full rounded-lg border bg-card px-3 py-2 text-sm"
            onChange={event => { setPage(0); setChannel(event.target.value as Channel || undefined); }}>
            <option value="">Todos os canais</option>
            {CHANNEL_ORDER.filter(value => value !== "telegram" || telegram).map(value => <option key={value} value={value}>{CHANNEL_LABEL[value]}</option>)}
          </select>
        </div>
      }>
        {loading ? <p role="status" className="text-sm text-text-2">Carregando indicadores…</p> :
          error ? <p role="alert" className="text-sm text-danger-text">{error}</p> : data &&
          <BusinessSummary>
            <BusinessMetric label="Mediana da equipe" value={duration(data.median)} icon={Timer} />
            <BusinessMetric label="No prazo · equipe" value={percent(data.within, data.human)} icon={CheckCircle2} />
            <BusinessMetric label="Mediana da Elo" value={duration(data.aiMedian)} icon={Bot} />
            <BusinessMetric label="Respostas da equipe" value={data.human} icon={UserRound} />
          </BusinessSummary>}
      </BusinessSection>
      {data && !loading && !error && <>
        <BusinessSection title="Fila atual" actions={<Link href="/inbox?vista=esperando&sla=vencido" className={buttonVariants({ variant: "outline", size: "sm" })}>Abrir atrasadas</Link>}>
          <BusinessSummary>
            <BusinessMetric label="No prazo" value={data.queue["on-time"]} icon={CheckCircle2} />
            <BusinessMetric label="Perto de vencer" value={data.queue.warning} icon={Clock3} attention={data.queue.warning > 0} />
            <BusinessMetric label="SLA vencido" value={data.queue.overdue} icon={AlarmClock} attention={data.queue.overdue > 0} />
            <BusinessMetric label="Sem responsável" value={data.queue.unassigned} icon={UserRound} />
          </BusinessSummary>
        </BusinessSection>
        <BusinessSection title="Agilidade por atendente">
          {data.ranking.length ? <div className="space-y-3">
            <p className="text-sm text-text-2">Ordenado pelo percentual no prazo e pela mediana de resposta. O volume ajuda a comparar atendentes com cargas diferentes.</p>
            <ul className="divide-y">
              {data.ranking.slice(current * pageSize, (current + 1) * pageSize).map(row => (
                <li key={row.id} className="grid gap-1 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-4">
                  <div className="min-w-0 break-words font-semibold">{row.name}</div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-text-2">
                    <span>{row.total} {row.total === 1 ? "resposta" : "respostas"}</span>
                    <span>Mediana · <strong className="text-text">{duration(row.median)}</strong></span>
                    <span>No prazo · <strong className="text-brand-text">{percent(row.within, row.total)}</strong></span>
                  </div>
                </li>
              ))}
            </ul>
            {last > 0 && <div className="flex flex-wrap items-center justify-end gap-2 text-sm">
              <PageControls page={current + 1} pages={last + 1}
                previous={<Button size="sm" variant="outline" onClick={() => setPage(current - 1)} disabled={current === 0}><PageLeft aria-hidden/><span>Anterior</span></Button>}
                next={<Button size="sm" variant="outline" onClick={() => setPage(current + 1)} disabled={current >= last}><span>Próxima</span><PageRight aria-hidden/></Button>} />
            </div>}
          </div> : <p className="text-sm text-text-2">Nenhuma primeira resposta com atendente identificado neste período.</p>}
          <p className="mt-3 text-xs text-text-2">
            {data.businessHours ? "Os tempos usam os minutos úteis configurados." : "Os tempos usam minutos corridos."}
            {" "}{data.ai} respostas da Elo · {data.unidentified} respostas humanas sem identificação individual. Comparação com as metas e equipes atuais.
          </p>
          {data.limited && <p className="mt-2 text-sm text-warning-text">A consulta atingiu o limite de registros. Selecione um período menor para ver os indicadores completos.</p>}
        </BusinessSection>
        {data.conversion && <BusinessSection title="Conversão por prazo de resposta" actions={funnels.length > 0 &&
          <label className="flex flex-wrap items-center gap-2 text-sm">
            Funil de vendas
            <select value={funnel} onChange={event => { setPage(0); setFunnel(event.target.value); }}
              className="max-w-full rounded-lg border bg-card px-3 py-2">
              <option value="">Todos os funis</option>
              {funnels.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>}>
          <div className="grid gap-3 sm:grid-cols-2">
            {[{ label: "Respondidas no prazo", value: data.conversion.onTime }, { label: "Respondidas com atraso", value: data.conversion.late }].map(({ label, value }) =>
              <div key={label} className="rounded-xl border bg-subtle px-4 py-3">
                <p className="text-sm font-semibold">{label}</p>
                <p className="my-1 text-xl font-semibold">{percent(value.won, value.total)}</p>
                <p className="text-xs text-text-2">{value.won} ganhas de {value.total} negociações encerradas</p>
              </div>)}
          </div>
          <p className="mt-3 text-xs text-text-2">Considera a primeira resposta humana registrada no período e o funil atual da negociação.</p>
        </BusinessSection>}
      </>}
    </div>
  );
}
