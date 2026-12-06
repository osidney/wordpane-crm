"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ChartNoAxesCombined, ListFilter, Radar } from "lucide-react";
import type { CommercialRecord, ProposalResultsDto, ProspectingResultsDto } from "@/server/analytics/results-commercial";
import { cn } from "@/lib/utils";
import { RateCard, StatCard } from "./stat-card";
import { ReportPanel, Section } from "./section";
import { TimeBars } from "./time-bars";
import styles from "./results.module.css";

type SectionProps<T> = { data: T | null; loading: boolean; error: string | null };
type Step = { label: string; count: number; records: CommercialRecord[] };
const integer = new Intl.NumberFormat("pt-BR");
const formatCount = (value: number) => integer.format(value);
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const dollar = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD" });
const prospectHref = (id: string) => "/prospeccao?empresa=" + encodeURIComponent(id);
const proposalHref = (id: string) => "/propostas?id=" + encodeURIComponent(id);

const sourceLabels: Record<string, string> = {
  maps: "Google Maps", linkedin: "LinkedIn", instagram: "Instagram", facebook: "Facebook",
  tiktok: "TikTok", youtube: "YouTube", website: "Sites", multiple: "Busca multicanal", unknown: "Fonte sem identificação",
};
const groupLabels = {service: "Serviço",source: "Fonte",search: "Busca"} as const;

function CommercialRecords({
  records,
  count,
  href,
}: {
  records: CommercialRecord[]; count: number; href: (id: string) => string;
}) {
  if (!records.length) return <p className="text-sm text-text-3">Nenhum registro nesta seleção.</p>;
  return (
    <div>
      <p className="mb-2 text-xs text-text-3">
        {records.length < count ? `${formatCount(records.length)} de ${formatCount(count)} registros` : `${formatCount(count)} ${count === 1 ? "registro" : "registros"}`}
      </p>
      <ul className="divide-y overflow-hidden rounded-lg border">
        {records.map(record => (
          <li key={record.id}>
            <Link href={href(record.id)} className="flex min-w-0 items-center justify-between gap-3 px-3 py-2 text-sm hover:bg-subtle">
              <span className="break-words [overflow-wrap:anywhere]">{record.label}</span>
              <ArrowUpRight size={14} aria-hidden className="shrink-0 text-text-3"/>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ConversionSteps({ steps, href }: { steps: Step[]; href: (id: string) => string }) {
  const [selection, setSelection] = useState(0);
  const selected = steps[selection] ?? steps[0];
  const max = Math.max(1, ...steps.map(step => step.count));
  return (
    <div className="grid items-start gap-4 sm:grid-cols-2">
      <ol className="space-y-2" aria-label="Etapas da conversão">
        {steps.map((step, index) => (
          <li key={step.label}>
            <button type="button" aria-pressed={step === selected} onClick={() => setSelection(index)}
              className={cn("w-full rounded-lg border p-2.5 text-left hover:bg-subtle", step === selected && "bg-subtle")}>
              <span className="flex justify-between gap-3 text-sm font-medium">
                <span>{step.label}</span><span className="tabular-nums">{formatCount(step.count)}</span>
              </span>
              <span className="mt-2 block h-2 overflow-hidden rounded-full bg-card" aria-hidden>
                <span className="block h-full rounded-full bg-brand" style={{ width: `${100 * step.count / max}%` }}/>
              </span>
            </button>
          </li>
        ))}
      </ol>
      {selected && <div aria-live="polite">
        <p className="mb-1 text-sm font-semibold">{selected.label}</p>
        <CommercialRecords records={selected.records} count={selected.count} href={href}/>
      </div>}
    </div>
  );
}

function ProspectingGroups({ groups }: {groups: ProspectingResultsDto["groups"]}) {
  const [dimension, setDimension] = useState<keyof typeof groupLabels>("service");
  const [selection, setSelection] = useState("");
  const items = groups[dimension];
  const selected = items.find(item => item.key === selection) ?? items[0];
  const max = Math.max(1, ...items.map(item => item.found));
  const showOutcomes = items.some(item => item.linked !== null);
  const groupLabel = (item: (typeof items)[number]) => dimension === "source" ? sourceLabels[item.label] ?? "Outra fonte" : item.label;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2" aria-label="Agrupar empresas por">
        {Object.entries(groupLabels).map(([key, label]) => (
          <button key={key} type="button" aria-pressed={key === dimension}
            onClick={() => {setDimension(key as keyof typeof groupLabels);setSelection("");}}
            className={cn("rounded-full border px-3 py-1.5 text-sm",key===dimension?"bg-brand-tint text-brand-text":"hover:bg-subtle")}>{label}</button>
        ))}
      </div>
      {dimension === "source" && <p className="text-xs text-text-3">Pesquisas feitas em várias fontes aparecem como busca multicanal.</p>}
      <div className="grid items-start gap-4 md:grid-cols-2">
        {items.length > 0 && (
          <div>
            <div className="mb-2 flex flex-wrap gap-3 text-xs text-text-2">
              <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-brand" aria-hidden/> Encontradas</span>
              {showOutcomes && <>
                <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-warning" aria-hidden/> Viraram oportunidade</span>
                <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-success" aria-hidden/> Com venda ganha</span>
              </>}
            </div>
            <ul className="space-y-2">
              {items.map(item => (
                <li key={item.key}>
                  <button type="button" aria-pressed={item === selected} onClick={() => setSelection(item.key)}
                    aria-label={groupLabel(item)+`, ${formatCount(item.found)} encontradas`+(item.linked===null?"":`, ${formatCount(item.linked)} viraram oportunidade, ${formatCount(item.won ?? 0)} com venda ganha`)}
                    className={cn("w-full rounded-lg border p-2.5 text-left hover:bg-subtle",item===selected && "bg-subtle")}>
                    <span className="flex justify-between gap-3 text-sm font-medium">
                      <span className="break-words [overflow-wrap:anywhere]">{groupLabel(item)}</span>
                      <span className="shrink-0 tabular-nums">{formatCount(item.found)}{item.linked !== null && ` · ${formatCount(item.linked)} · ${formatCount(item.won ?? 0)}`}</span>
                    </span>
                    <span className="mt-2 grid gap-1" aria-hidden>
                      <span className="h-1.5 rounded-full bg-brand" style={{ width: `${100 * item.found / max}%` }}/>
                      {item.linked !== null && <span className="h-1.5 rounded-full bg-warning" style={{width:`${100 * item.linked / max}%`}}/>}
                      {item.won !== null && <span className="h-1.5 rounded-full bg-success" style={{width:`${100 * item.won / max}%`}}/>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {selected ? <div aria-live="polite">
          <p className="mb-1 text-sm font-semibold">{groupLabel(selected)} · Empresas encontradas</p>
          <CommercialRecords records={selected.records} count={selected.found} href={prospectHref}/>
        </div> : <p className="text-sm text-text-3">Nenhuma empresa encontrada neste período.</p>}
      </div>
    </div>
  );
}

export function ProspectingResultsSection({ data, loading, error }: SectionProps<ProspectingResultsDto>) {
  return (
    <Section id="resultados-prospeccao" title="Prospecção" loading={loading} error={error} hasData={!!data}
      hint="Atribuição pela primeira busca em que cada empresa foi encontrada. As etapas comerciais consideram o fim de cada período.">
      {data && (
        <div className="space-y-5">
          <div className={styles.metrics}>
            <StatCard label="Empresas únicas encontradas" value={formatCount(data.found.current)} compare={data.found}/>
            {data.linked && <StatCard label="Viraram oportunidade" value={formatCount(data.linked.current)} compare={data.linked}/>}
            {data.won && <StatCard label="Com venda ganha" value={formatCount(data.won.current)} compare={data.won}/>}
            {data.conversion && <RateCard label="Conversão em oportunidade" rate={data.conversion} unit="empresas"/>}
            <StatCard label="Custo Apify no período" value={data.costUsd===null ? "—" : dollar.format(data.costUsd)}
              hint={data.costUsd===null ? "Sem custo completo registrado" : "Pesquisas iniciadas no período"}/>
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <ReportPanel title="Conversão das empresas encontradas" icon={Radar}>
              <ConversionSteps href={prospectHref} steps={[
                {label:"Encontradas",...data.outcomes.found},
                ...(data.outcomes.linked?[{label:"Viraram oportunidade",...data.outcomes.linked}]:[]),
                ...(data.outcomes.won?[{label:"Com venda ganha",...data.outcomes.won}]:[]),
              ]}/>
            </ReportPanel>
            <ReportPanel title="Evolução das descobertas" icon={ChartNoAxesCombined}>
              <TimeBars title="Empresas únicas encontradas" points={data.foundOverTime} format={formatCount} unit="Empresas"/>
            </ReportPanel>
          </div>
          <ReportPanel title="Origem das oportunidades" icon={ListFilter}>
            <ProspectingGroups groups={data.groups}/>
          </ReportPanel>
        </div>
      )}
    </Section>
  );
}

export function ProposalResultsSection({ data, loading, error }: SectionProps<ProposalResultsDto>) {
  return (
    <Section id="resultados-propostas" title="Propostas" loading={loading} error={error} hasData={!!data}
      hint="Propostas agrupadas pelo primeiro envio registrado. O aceite é contado até o fim de cada período.">
      {data && (
        <div className="space-y-5">
          <div className={styles.metrics}>
            <StatCard label="Propostas enviadas" value={formatCount(data.sent.current)} compare={data.sent}/>
            <StatCard label="Propostas aceitas" value={formatCount(data.accepted.current)} compare={data.accepted}/>
            <RateCard label="Taxa de aceite" rate={data.acceptance} unit="propostas enviadas"/>
            <StatCard label="Mediana até o aceite" value={data.medianDays===null ? "—" : `${decimal.format(data.medianDays)} dias`}
              hint={data.medianDays===null ? "Sem aceites neste período" : "A partir do primeiro envio registrado"}/>
            {data.paid !== null && <StatCard label="Propostas pagas" value={formatCount(data.paid)}
              hint="Situação atual da cobrança no Asaas em produção"/>}
          </div>
          <div className="grid gap-4 xl:grid-cols-2">
            <ReportPanel title="Conversão de propostas enviadas" icon={ListFilter}>
              <ConversionSteps href={proposalHref} steps={[
                {label:"Enviadas",...data.outcomes.sent},
                {label:"Aceitas",...data.outcomes.accepted},
                ...(data.outcomes.paid?[{label:"Pagas até a consulta",...data.outcomes.paid}]:[]),
              ]}/>
            </ReportPanel>
            <ReportPanel title="Evolução de envios e aceites" icon={ChartNoAxesCombined}>
              <div className="space-y-6">
                <TimeBars title="Propostas enviadas" points={data.sentOverTime} format={formatCount} unit="Propostas enviadas"/>
                <TimeBars title="Propostas aceitas, pela data de envio" points={data.acceptanceOverTime.map(point=>({
                  bucket:point.bucket,value:point.accepted,detail:`${formatCount(point.sent)} enviadas`,
                }))} format={formatCount} unit="Propostas aceitas"/>
              </div>
            </ReportPanel>
          </div>
        </div>
      )}
    </Section>
  );
}
