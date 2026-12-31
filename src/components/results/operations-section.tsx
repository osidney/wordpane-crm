"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { CalendarCheck, ChartColumn, CircleDollarSign, ListChecks } from "lucide-react";
import type { AgendaResultsDto, FinanceResultsDto, TasksResultsDto } from "@/server/analytics/results-operations";
import { financeStates } from "@/lib/finance-ledger";
import { meetingHref } from "@/lib/meeting-progress";
import { BarChart } from "./bar-chart";
import { Rate, ReportPanel, Section } from "./section";

type ReportProps<T> = { data?: T | null; loading: boolean; error?: string | null };
type Metric = { label: string; current: number; previous?: number };
type SeriesGroup<K extends string> = { key: K; label: string; color: string };
type Row = { key: string; cells: ReactNode[] };

const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const count = new Intl.NumberFormat("pt-BR");
const month = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "short", year: "2-digit" });
const fullDate = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", dateStyle: "short" });
const fmtMoney = (value: number) => money.format(value / 100);
const fmtCount = (value: number) => count.format(value);
const fmtDate = (value: string) => fullDate.format(new Date(value + "T00:00:00Z"));
const fmtBucket = (value: string) => value.length === 7 ? month.format(new Date(value + "-01T00:00:00Z")) : fmtDate(value);
const dashboardLink = "text-sm font-medium text-brand-text underline underline-offset-2";
const colors = ["bg-brand", "bg-info", "bg-danger", "bg-warning", "bg-muted-foreground"] as const;

function Metrics({ metrics, format = fmtCount }: { metrics: Metric[]; format?: (value: number) => string }) {
  return <dl className={metrics.length === 6 ? "grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" : "grid grid-cols-2 gap-3 lg:grid-cols-4"}>
    {metrics.map(({ label, current, previous }) => (
      <div key={label} className="rounded-xl border bg-subtle px-3 py-3">
        <dt className="text-xs font-semibold text-text-2">{label}</dt>
        <dd className="mt-1 text-lg font-semibold tabular-nums">{format(current)}</dd>
        {previous !== undefined && <dd className="text-xs text-text-3">Período anterior · {format(previous)}</dd>}
      </div>
    ))}
  </dl>;
}

function RecordTable({ headings, rows, empty }: { headings: string[]; rows: Row[]; empty: string }) {
  if (!rows.length) return <p className="py-3 text-sm text-text-3">{empty}</p>;
  return <div className="min-w-0 overflow-x-auto">
    <table className="w-full text-left text-sm">
      <thead className="text-xs text-text-3"><tr>
        {headings.map((label) => <th className="border-b py-2 pr-4 font-semibold" scope="col" key={label}>{label}</th>)}
      </tr></thead>
      <tbody>
        {rows.map(({ key, cells }) => <tr className="border-b last:border-0" key={key}>
          {cells.map((cell, index) => <td className="py-2 pr-4 align-top" key={headings[index]}>{cell}</td>)}
        </tr>)}
      </tbody>
    </table>
  </div>;
}

function Series<K extends string>({
  points, groups, format = fmtCount, tableTitle,
}: {
  points: ({ bucket: string } & Record<K, number>)[];
  groups: SeriesGroup<K>[];
  format?: (v: number) => string;
  tableTitle: string;
}) {
  const max = Math.max(0, ...points.map((point) => groups.reduce((sum, group) => sum + point[group.key], 0)));
  if (!max) return <p className="py-3 text-sm text-text-3">Sem movimentações neste período.</p>;

  return <figure className="min-w-0">
    <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-2">
      {groups.map(({ key, label, color }) => <li className="flex items-center gap-1.5" key={key}>
        <span className={"h-2.5 w-2.5 rounded-sm " + color} aria-hidden />{label}
      </li>)}
    </ul>
    <div className="space-y-2">
      {points.map((point) => {
        const whole = groups.reduce((sum, group) => sum + point[group.key], 0);
        const label = groups.map((group) => group.label + " " + format(point[group.key])).join(" · ");
        return <div className="grid min-w-0 grid-cols-[5rem_minmax(0,1fr)_auto] items-center gap-2 text-xs" key={point.bucket}>
          <span className="text-text-2">{fmtBucket(point.bucket)}</span>
          <div className="flex h-3 overflow-hidden rounded bg-subtle" aria-hidden title={label}>
            {groups.map((group) => <span key={group.key} className={group.color} style={{ width: (point[group.key] / max) * 100 + "%" }} />)}
          </div>
          <span className="text-right tabular-nums text-text-2" title={label}>{format(whole)}</span>
        </div>;
      })}
    </div>
    <details className="mt-3 rounded-lg border px-3 py-2 text-sm">
      <summary className="cursor-pointer font-medium text-brand-text">Ver valores por período</summary>
      <div className="mt-2" aria-label={tableTitle}>
        <RecordTable
          empty="Sem dados."
          headings={["Período", ...groups.map((group) => group.label)]}
          rows={points.map((point) => ({ key: point.bucket, cells: [fmtBucket(point.bucket), ...groups.map((group) => format(point[group.key]))] }))}
        />
      </div>
    </details>
  </figure>;
}

const financeGroups = [
  { key: "received", label: "Recebido", color: colors[0] },
  { key: "confirmed", label: "A compensar", color: colors[1] },
  { key: "open", label: "Em aberto", color: colors[4] },
  { key: "overdue", label: "Em atraso", color: colors[2] },
] as const;

export function FinanceResults({ data, loading, error }: ReportProps<FinanceResultsDto>) {
  const [filter, setFilter] = useState("all");
  const entries = data?.records.filter((record) => filter === "all" || filter === record.state) ?? [];
  return <Section title="Financeiro" hint="Valores agrupados pela data de vencimento, com a situação atual da cobrança."
    loading={loading} error={error} hasData={data !== undefined && !(loading && data === null)} empty={data === null}
    emptyText="O relatório depende de acesso ao Financeiro e uma conta Asaas ativa."
    right={<Link className={dashboardLink} href="/recorrencias">Abrir Financeiro</Link>}>
    {data && <div className="space-y-4">
      {(data.simulated || data.environment === "sandbox" || data.failures > 0) && (
        <div className="rounded-xl border bg-subtle px-3 py-2 text-sm text-text-2">
          {data.simulated ? "Ambiente simulado. Estes valores são de demonstração." : data.environment === "sandbox" ? "Ambiente de testes do Asaas." : null}
          {data.failures > 0 && <p>Dados parciais. {fmtCount(data.failures)} vínculo(s) do Asaas não foram consultados.</p>}
        </div>
      )}
      <Metrics format={fmtMoney} metrics={financeGroups.map(({ key, label }) => ({ label, current: data.current[key], previous: data.previous[key] }))} />
      <ReportPanel title="Valores por vencimento" icon={ChartColumn}>
        <Series points={data.series} groups={[...financeGroups]} format={fmtMoney} tableTitle="Valores por vencimento" />
      </ReportPanel>
      <div className="grid gap-4 xl:grid-cols-2">
        <ReportPanel title="Atraso atual por faixa" icon={CircleDollarSign}>
          <RecordTable headings={["Idade do atraso", "Cobranças", "Total"]} empty="Sem atrasos."
            rows={data.aging.map((row) => ({ key: row.label, cells: [row.label, fmtCount(row.count), fmtMoney(row.cents)] }))} />
        </ReportPanel>
        <ReportPanel title="Composição dos vencimentos" icon={CircleDollarSign}>
          <RecordTable headings={["Origem e tipo", "Cobranças", "Total"]} empty="Sem cobranças no período."
            rows={data.composition.map((row) => ({ key: row.key, cells: [row.label, fmtCount(row.count), fmtMoney(row.cents)] }))} />
        </ReportPanel>
      </div>
      <ReportPanel title="Cobranças do período" icon={CircleDollarSign}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-text-2">
          <p>{fmtCount(data.records.length)} de {fmtCount(data.totalRecords)} cobranças carregadas</p>
          <label className="inline-flex items-center gap-2">
            Situação
            <select value={filter} onChange={(event) => setFilter(event.target.value)} className="rounded-lg border bg-background px-2 py-1">
              <option value="all">Todas</option>
              {financeGroups.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        </div>
        <RecordTable headings={["Cobrança", "Vencimento", "Situação", "Valor", "Acesso"]} empty="Sem cobranças nesta seleção."
          rows={entries.map((row) => ({ key: row.id, cells: [
            <div key="charge"><span className="block">{row.title}</span><span className="text-xs text-text-3">{row.name} · {row.origin} · {row.kind}</span></div>,
            fmtDate(row.due), financeStates[row.state], fmtMoney(row.cents),
            row.invoice || row.lead ? <div key="links" className="flex flex-wrap gap-2">
              {row.invoice && <a className={dashboardLink} href={row.invoice} target="_blank" rel="noreferrer">Ver fatura</a>}
              {row.lead && <Link className={dashboardLink} href={"/pipeline?oferta=" + encodeURIComponent(row.lead)}>Ver oferta</Link>}
            </div> : "—",
          ] }))} />
      </ReportPanel>
    </div>}
  </Section>;
}

const agendaGroups = [
  { key: "done", label: "Realizadas", color: colors[0] },
  { key: "absent", label: "Faltas", color: colors[2] },
  { key: "cancelled", label: "Canceladas", color: colors[4] },
  { key: "pending", label: "Sem desfecho", color: colors[3] },
  { key: "upcoming", label: "Agendadas", color: colors[1] },
] as const;

export function AgendaResults({ data, loading, error }: ReportProps<AgendaResultsDto>) {
  return <Section title="Agenda" hint="Reuniões pela data agendada e pelo desfecho registrado."
    loading={loading} error={error} hasData={data !== undefined} empty={data === null} emptyText="Sem acesso aos dados da Agenda."
    right={<Link className={dashboardLink} href="/agenda?tipo=meet">Abrir Agenda</Link>}>
    {data && <div className="space-y-4">
      <Metrics metrics={[
        { label: "Agendadas", current: data.current.upcoming, previous: data.previous.upcoming },
        { label: "Confirmadas", current: data.current.confirmed, previous: data.previous.confirmed },
        ...agendaGroups.filter(({ key }) => key !== "upcoming").map(({ key, label }) => ({ label, current: data.current[key], previous: data.previous[key] })),
      ]} />
      <div className="grid gap-2 rounded-xl border bg-subtle p-3 text-sm md:grid-cols-3">
        <p>Comparecimento · <Rate rate={data.attendance} unit="reuniões com desfecho" /></p>
        <p>Registro do desfecho · <Rate rate={data.recordedOutcome} unit="reuniões elegíveis" /></p>
        <p>Confirmações de presença podem incluir reuniões que já tiveram desfecho.</p>
      </div>
      <ReportPanel title="Reuniões ao longo do período" icon={ChartColumn}>
        <Series points={data.series} groups={[...agendaGroups]} tableTitle="Agenda por período" />
      </ReportPanel>
      <div className="grid gap-4 xl:grid-cols-2">
        <ReportPanel title="Origem do agendamento" icon={CalendarCheck}><BarChart items={data.sources.filter((item) => item.count > 0)} /></ReportPanel>
        <ReportPanel title="Reuniões por anfitrião" icon={CalendarCheck}><BarChart items={data.hosts} /></ReportPanel>
      </div>
      <ReportPanel title="Reuniões do período" icon={CalendarCheck}>
        <p className="mb-2 text-xs text-text-3">{fmtCount(data.records.length)} de {fmtCount(data.totalRecords)} reuniões carregadas</p>
        <RecordTable headings={["Data", "Anfitrião", "Situação", "Origem", "Acesso"]} empty="Sem reuniões neste período."
          rows={data.records.map((row) => ({ key: row.id, cells: [
            fmtDate(row.date), row.host || "—",
            (agendaGroups.find((group) => group.key === row.kind)?.label ?? "—") + (row.confirmed ? " · presença confirmada" : ""),
            row.source === "ai" ? "IA" : "Equipe e outros",
            <Link key="meeting" className={dashboardLink} href={meetingHref(row.id, row.date)} prefetch={false}>Ver reunião</Link>,
          ] }))} />
      </ReportPanel>
    </div>}
  </Section>;
}

const taskGroups = [
  { key: "created", label: "Criadas", color: colors[1] },
  { key: "completed", label: "Concluídas", color: colors[0] },
] as const;

export function TasksResults({ data, loading, error }: ReportProps<TasksResultsDto>) {
  return <Section title="Tarefas" hint="Tarefas principais visíveis para você. Criações e conclusões usam as datas de cada evento."
    loading={loading} error={error} hasData={data !== undefined} empty={data === null} emptyText="Sem acesso aos dados de Tarefas."
    right={<Link className={dashboardLink} href="/tarefas">Abrir tarefas</Link>}>
    {data && <div className="space-y-4">
      <Metrics metrics={[
        ...taskGroups.map(({ key, label }) => ({ label, current: data.current[key], previous: data.previous[key] })),
        { label: "Pendentes agora", current: data.pending }, { label: "Atrasadas agora", current: data.overdue },
      ]} />
      <p className="text-sm text-text-2">Conclusão no prazo · <Rate rate={data.onTime} unit="tarefas concluídas com prazo" /></p>
      <ReportPanel title="Tarefas criadas e concluídas" icon={ChartColumn}>
        <Series points={data.series} groups={[...taskGroups]} tableTitle="Tarefas por período" />
      </ReportPanel>
      <ReportPanel title="Tarefas em atraso" icon={ListChecks}>
        <p className="mb-2 text-xs text-text-3">{fmtCount(data.records.length)} de {fmtCount(data.overdue)} tarefas carregadas</p>
        <RecordTable headings={["Tarefa", "Prazo"]} empty="Nenhuma tarefa principal em atraso."
          rows={data.records.map((row) => ({ key: row.id, cells: [
            <Link key="task" className={dashboardLink} href={"/tarefas/" + encodeURIComponent(row.id)}>{row.title}</Link>,
            row.due ? new Date(row.due).toLocaleString("pt-BR", { timeZone: data.timezone, dateStyle: "short", timeStyle: "short" }) : "—",
          ] }))} />
      </ReportPanel>
    </div>}
  </Section>;
}
