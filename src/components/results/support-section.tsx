"use client";

import Link from "next/link";
import { Activity, ArrowUpRight, Clock3, Megaphone, MessageSquare, Radio } from "lucide-react";
import { CHANNEL_LABEL, CHANNEL_ORDER, isChannel, type Channel } from "@/lib/channels";
import { cn } from "@/lib/utils";
import type { CampaignsResultsDto, SupportBlockDto } from "@/server/analytics/results-support";
import { BarChart } from "./bar-chart";
import { Rate, ReportPanel, Section } from "./section";
import { RateCard, StatCard } from "./stat-card";
import { TimeBars } from "./time-bars";

type BlockProps<T> = { data: T | null; loading: boolean; error: string | null };

const numberFormat = new Intl.NumberFormat("pt-BR");
const number = (value: number) => numberFormat.format(value);

function duration(value: number | null) {
  if (value === null) return "—";
  if (value < 60) return `${value} s`;
  if (value < 3600) return `${Math.floor(value / 60)} min ${value % 60} s`;
  if (value < 86_400) return `${Math.floor(value / 3600)} h ${Math.floor((value % 3600) / 60)} min`;
  return `${Math.floor(value / 86_400)} d ${Math.floor((value % 86_400) / 3600)} h`;
}

const weekdays = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const hours = Array.from({ length: 24 }, (_, hour) => hour);
const heatIntensity = ["bg-subtle", "bg-brand/20", "bg-brand/40", "bg-brand/65", "bg-brand"];

function PeakHours({ entries, timezone }: { entries: SupportBlockDto["peakHours"]; timezone: string }) {
  if (entries.length === 0) return <p className="text-sm text-text-3">Nenhuma mensagem recebida no período.</p>;
  const counts = new Map(entries.map(({ weekday, hour, count }) => [weekday * 24 + hour, count]));
  const max = Math.max(1, ...entries.map(({ count }) => count));
  return (
    <figure>
      <figcaption className="mb-3 text-xs text-text-3">Mensagens recebidas por dia e hora · {timezone}</figcaption>
      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Mapa de horários do atendimento">
        <table className="w-full min-w-[35rem] table-fixed border-separate border-spacing-[3px] text-center text-[10px] text-text-3">
          <thead>
            <tr>
              <td className="w-8" />
              {hours.map((hour) => (
                <th key={hour} scope="col" className="font-medium">
                  <span className={cn(hour % 3 !== 0 && "sr-only")}>{String(hour).padStart(2, "0")}h</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weekdays.map((day, index) => (
              <tr key={day}>
                <th scope="row" className="text-left font-medium">{day}</th>
                {hours.map((hour) => {
                  const count = counts.get((index + 1) * 24 + hour) ?? 0;
                  const level = count ? Math.ceil((count / max) * 4) : 0;
                  return (
                    <td key={hour} className={cn("h-[18px] rounded-sm", heatIntensity[level])} title={`${day}, ${hour}h · ${number(count)} mensagens`}>
                      <span className="sr-only">{number(count)} mensagens</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex items-center justify-end gap-1 text-[10px] text-text-3" aria-hidden>
        <span className="mr-1">Menos mensagens</span>
        {heatIntensity.map((color) => <span key={color} className={cn("size-3 rounded-sm", color)} />)}
        <span className="ml-1">Mais mensagens</span>
      </div>
    </figure>
  );
}

export function SupportSection({
  data, loading, error, channel, onChannelChange, telegram,
}: BlockProps<SupportBlockDto> & { telegram?: boolean; channel?: Channel; onChannelChange?: (channel?: Channel) => void }) {
  const localDate = data && new Intl.DateTimeFormat("pt-BR", {
    timeZone: data.timezone, dateStyle: "short", timeStyle: "short",
  });
  return (
    <Section
      title="Atendimento"
      hint="Volume por canal, horários de maior movimento e tempo até a primeira resposta."
      loading={loading}
      error={error}
      hasData={data !== null}
      empty={data?.empty}
      emptyText={data?.available === false ? "O acesso à Caixa de entrada é necessário para ver estes dados." : "Nenhuma conversa com mensagens recebidas nos períodos comparados."}
      right={onChannelChange && (
        <label className="flex items-center gap-2 text-xs font-medium text-text-2">
          Canal
          <select className="h-9 rounded-lg border bg-card px-2 text-sm text-foreground" value={channel ?? ""}
            onChange={(event) => onChannelChange(isChannel(event.target.value) ? event.target.value : undefined)}>
            <option value="">Todos os canais</option>
            {CHANNEL_ORDER.filter(key => key !== "telegram" || telegram).map((key) => <option key={key} value={key}>{CHANNEL_LABEL[key]}</option>)}
          </select>
        </label>
      )}
    >
      {data && (
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Conversas com entrada" value={number(data.conversations.current)} compare={data.conversations} />
            <StatCard label="Conversas respondidas" value={number(data.answered.current)} compare={data.answered} />
            <RateCard label="Taxa de resposta" rate={data.replyRate} unit="conversas" />
            <StatCard
              label="Mediana da primeira resposta"
              value={duration(data.responseSeconds.median)}
              compare={data.responseSeconds.median !== null && data.responseSeconds.previousMedian !== null
                ? { current: data.responseSeconds.median, previous: data.responseSeconds.previousMedian } : undefined}
              previousLabel={duration(data.responseSeconds.previousMedian)}
              hint={`${number(data.responseSeconds.sample)} respostas medidas · P90 ${duration(data.responseSeconds.p90)}`}
              inverted
            />
          </div>
          <div className="grid gap-3 xl:grid-cols-2">
            <ReportPanel title="Movimento no período" icon={Activity}>
              <div className="space-y-5">
                <TimeBars title="Conversas com entrada" points={data.series.map((row) => ({
                  bucket: row.bucket, value: row.conversations, detail: `${number(row.answered)} respondidas`,
                }))} format={number} unit="conversas" />
                <BarChart items={[
                  { key: "ai", label: "Primeira resposta da IA", count: data.aiFirstResponses },
                  { key: "other", label: "Outras primeiras respostas", count: data.answered.current - data.aiFirstResponses },
                ].filter((item) => item.count > 0)} emptyText="Nenhuma resposta registrada no período." />
              </div>
            </ReportPanel>
            <ReportPanel title="Horários de maior movimento" icon={Clock3}>
              <PeakHours entries={data.peakHours} timezone={data.timezone} />
            </ReportPanel>
          </div>
          <div className="grid gap-3 xl:grid-cols-2">
            <ReportPanel title="Desempenho por canal" icon={Radio}>
              {data.channels.length ? (
                <ul className="divide-y">
                  {data.channels.map((row) => (
                    <li key={row.channel} className="flex flex-wrap items-start justify-between gap-2 py-2 first:pt-0 last:pb-0">
                      <div>
                        <p className="text-sm font-medium">{CHANNEL_LABEL[row.channel]}</p>
                        <p className="text-xs text-text-3">{number(row.answered)} de {number(row.conversations)} conversas respondidas</p>
                      </div>
                      <span className="rounded-lg bg-subtle px-2 py-1 text-xs tabular-nums text-text-2">Mediana {duration(row.median)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-text-3">Nenhuma entrada registrada no período.</p>}
            </ReportPanel>
            <ReportPanel title="Conversas mais recentes" icon={MessageSquare}>
              {data.recent.length ? (
                <ul className="max-h-64 divide-y overflow-y-auto">
                  {data.recent.map((row) => (
                    <li key={row.id}>
                      <Link className="flex min-w-0 items-center gap-2 rounded-lg px-1 py-2 hover:bg-subtle" href={`/inbox?conversation=${encodeURIComponent(row.id)}`}>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{row.name?.trim() || "Contato sem nome"}</p>
                          <p className="text-xs text-text-3">{CHANNEL_LABEL[row.channel]} · {localDate?.format(new Date(row.firstAt))}</p>
                        </div>
                        <span className="shrink-0 text-xs text-text-3">{row.seconds === null ? "Sem resposta" : duration(row.seconds)}</span>
                        <ArrowUpRight size={14} className="shrink-0 text-brand-text" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-text-3">Nenhuma conversa no período.</p>}
            </ReportPanel>
          </div>
          <p className="text-xs text-text-3">A primeira resposta é medida a partir da primeira entrada de cada conversa no período, até o fim do período. Disparos identificados de campanhas e modelos enviados pela caixa de entrada ficam fora da medição. P90 é o tempo em que 90% das respostas medidas já haviam ocorrido.</p>
        </div>
      )}
    </Section>
  );
}

const campaignStatuses = [
  { key: "read", label: "Leitura confirmada" },
  { key: "delivered", label: "Entregues sem confirmação de leitura" },
  { key: "sent", label: "Enviados sem recibo de entrega" },
  { key: "failed", label: "Falha registrada" },
  { key: "uncertain", label: "Envio sem confirmação" },
] as const;

export function CampaignsResultsSection({ data, loading, error }: BlockProps<CampaignsResultsDto>) {
  return (
    <Section title="Campanhas" hint="Envios de WhatsApp, confirmação do provedor e respostas por campanha e variação."
      loading={loading} error={error} hasData={data !== null} empty={data?.empty} emptyText="Nenhuma tentativa de envio registrada nos períodos comparados."
    >
      {data && (
        <div className="space-y-4">
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Mensagens enviadas" value={number(data.sent.current)} compare={data.sent} />
            <StatCard label="Destinatários únicos" value={number(data.contacts.current)} compare={data.contacts} />
            <StatCard label="Destinatários que responderam" value={number(data.replied.current)} compare={data.replied} />
            <RateCard label="Taxa de resposta" rate={data.replyRate} unit="destinatários" />
          </div>
          <div className="grid gap-3 xl:grid-cols-2">
            <ReportPanel title="Volume de envios" icon={Activity}>
              <TimeBars title="Mensagens enviadas" points={data.series.map((row) => ({
                bucket: row.bucket, value: row.sent,
              }))} format={number} unit="mensagens" />
            </ReportPanel>
            <ReportPanel title="Último status dos envios e tentativas" icon={Megaphone}>
              <BarChart items={campaignStatuses.flatMap((status) => {
                const count = data.status.find((row) => row.key === status.key)?.count ?? 0;
                return count ? [{ ...status, count }] : [];
              })} emptyText="Nenhum status registrado no período." />
            </ReportPanel>
          </div>
          {data.campaigns.length > 0 && (
            <ReportPanel title="Campanhas com maior volume · até 12" icon={Megaphone}>
              <div className="divide-y">
                {data.campaigns.map((campaign) => {
                  const variants = data.variants.filter((row) => row.id === campaign.id);
                  return (
                    <div key={campaign.id} className="py-3 first:pt-0 last:pb-0">
                      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                        <Link className="inline-flex max-w-full items-center gap-1 break-words text-sm font-medium text-brand-text hover:underline" href={`/campanhas?campanha=${encodeURIComponent(campaign.id)}`}>
                          {campaign.name} <ArrowUpRight size={14} className="shrink-0" aria-hidden />
                        </Link>
                        <p className="text-xs tabular-nums text-text-3">{number(campaign.sent)} envios · {number(campaign.contacts)} destinatários · {number(campaign.replied)} responderam</p>
                      </div>
                      <div className="mt-1 text-xs text-text-3"><Rate rate={campaign.replyRate} unit="destinatários" /></div>
                      {variants.length > 1 && (
                        <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {variants.map((row) => (
                            <li key={row.variant} className="space-y-1 rounded-lg border bg-subtle px-3 py-2 text-xs">
                              <p className="font-medium">Variação {String.fromCharCode(64 + row.variant)}</p>
                              <p className="text-text-3">{number(row.sent)} envios · {number(row.replied)} destinatários responderam</p>
                              <Rate rate={row.replyRate} unit="destinatários" />
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </ReportPanel>
          )}
          <p className="text-xs text-text-3">Os status exibem o último recibo conhecido de cada mensagem, agrupado pela data do envio ou da tentativa. As respostas são atribuídas pelo CRM em até sete dias após um envio e podem incluir pedidos de descadastro. As taxas consideram respostas registradas até o fim do período selecionado.</p>
        </div>
      )}
    </Section>
  );
}
