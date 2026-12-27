"use client";

import { LabelChip } from "@/components/contact-labels";
import styles from "./results.module.css";
import type { SalesBlockDto } from "@/lib/analytics";
import { formatMoneyCents } from "@/lib/money";
import { SalesDashboard } from "./sales-overview";
import { Funnel } from "./funnel";
import { Section, Subhead } from "./section";
import { RateCard, StatCard } from "./stat-card";
import { TimeBars } from "./time-bars";

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** 019 — Ventas: los indicadores, la serie, el embudo y las pérdidas. */
export function SalesSection({
  data,
  loading,
  error,
  currency,
  onSources,
}: {
  data: SalesBlockDto | null;
  loading: boolean;
  error: string | null;
  currency: string;
  onSources?: () => void;
}) {
  const money = (c: number | null) => formatMoneyCents(c, currency) ?? "—";
  return (
    <>
      {data?.overview && !error && (
        <div aria-busy={loading} className={loading ? "opacity-60" : undefined}>
          <SalesDashboard
            key={data.period.from + data.period.to}
            data={data}
            overview={data.overview}
            currency={currency}
            onSources={onSources}
          />
        </div>
      )}
      <Section
        id="ventas"
        title={data?.overview ? "Detalhes das vendas" : "Vendas"}
        hint="Acompanhe a entrada de leads, os fechamentos e as etapas com maior tempo de espera."
        loading={loading}
        error={error}
        hasData={!!data}
        emptyText="Nenhum lead novo ou fechamento neste período. Selecione um período mais amplo."
      >
        {data && (
          <div className="space-y-6">
            {data.empty && (
              <p className="text-sm text-text-2">Nenhum lead novo ou fechamento neste período.</p>
            )}
            {!!data.labels?.length && (
              <details className="rounded-2xl border bg-background p-4">
                <summary className="cursor-pointer font-semibold">
                  Conversão e vendas por etiqueta · {data.labels.length}
                </summary>
                <p className="my-3 text-xs text-text-2">
                  Negociações criadas no período, pelas etiquetas e etapas atuais. Valores ganhos em{" "}
                  {currency}. Os grupos podem se sobrepor.
                </p>
                {data.labels.map((l) => (
                  <div
                    key={l.id}
                    className="grid grid-cols-2 items-center gap-2 border-t py-3 text-sm lg:grid-cols-4"
                  >
                    <span>
                      <LabelChip label={l} />
                    </span>
                    <span>
                      {l.won} de {l.count} ganhas
                    </span>
                    <span>
                      {((100 * l.won) / l.count).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}% de
                      conversão
                    </span>
                    <b>{money(l.cents)}</b>
                  </div>
                ))}
              </details>
            )}
            <div className={data.overview ? "grid gap-3 sm:grid-cols-2" : styles.metrics}>
              <StatCard
                label="Novos leads"
                value={String(data.kpis.newLeads.current)}
                compare={data.kpis.newLeads}
              />
              {!data.overview && (
                <>
                  <StatCard
                    label="Negociações ganhas"
                    value={String(data.kpis.won.current)}
                    compare={data.kpis.won}
                  />
                  <StatCard
                    label="Valor das negociações ganhas"
                    value={money(data.kpis.wonCents.current)}
                    compare={data.kpis.wonCents}
                    previousLabel={money(data.kpis.wonCents.previous)}
                  />
                </>
              )}
              <StatCard
                label="Negociações perdidas"
                value={String(data.kpis.lost.current)}
                compare={data.kpis.lost}
                inverted
              />
              {!data.overview && (
                <>
                  <RateCard
                    label="Taxa de fechamento"
                    rate={data.kpis.winRate}
                    unit={data.kpis.winRate.sample === 1 ? "negociação encerrada" : "negociações encerradas"}
                  />
                  <StatCard
                    label="Ticket médio"
                    value={money(data.kpis.avgTicketCents)}
                    hint={
                      data.kpis.avgTicketCents === null
                        ? "nenhuma negociação ganha com valor informado"
                        : undefined
                    }
                  />
                </>
              )}
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <TimeBars
                title="Novos leads"
                unit="Leads"
                points={data.series.map((s) => ({ bucket: s.bucket, value: s.newLeads }))}
                format={(v) => String(v)}
              />
              <TimeBars
                title="Negociações ganhas"
                unit="Negociações ganhas"
                points={data.series.map((s) => ({
                  bucket: s.bucket,
                  value: s.won,
                  detail: s.wonCents > 0 ? money(s.wonCents) : undefined,
                }))}
                format={(v) => String(v)}
                emptyText="Nenhuma negociação ganha neste período."
              />
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <div>
                <Subhead>Funil dos leads que entraram neste período</Subhead>
                <div className="grid gap-3">
                  {(data.funnels ?? [{ id: "principal", name: "Principal", steps: data.funnel }]).map((f) => (
                    <section
                      key={f.id}
                      aria-label={"Funil " + f.name}
                      className="rounded-xl border bg-card p-4"
                    >
                      <h4 className="mb-3 font-semibold">{f.name}</h4>
                      <Funnel steps={f.steps} />
                    </section>
                  ))}
                </div>
              </div>

              <div className="space-y-6">
                <div>
                  <Subhead>Etapas com maior espera</Subhead>
                  {data.timing.length === 0 ? (
                    <p className="text-sm text-text-3">
                      Ainda não há movimentações suficientes para medir o tempo.
                    </p>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="sr-only">
                        <tr>
                          <th scope="col">Etapa</th>
                          <th scope="col">Média de dias</th>
                          <th scope="col">Movimentações medidas</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.timing.map((t) => (
                          <tr key={t.stageId ?? t.name} className="border-b last:border-0">
                            <td className="py-1.5 pr-2">{t.name}</td>
                            <td className="py-1.5 text-right tabular-nums">{t.avgDays ?? "—"} dias</td>
                            <td className="w-24 py-1.5 text-right text-xs text-text-3 tabular-nums">
                              {t.sample} mov.
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  {data.timeToWinDays !== null && (
                    <p className="mt-2 text-xs text-text-3">
                      Tempo até o fechamento:{" "}
                      <strong className="font-semibold text-foreground">
                        {plural(data.timeToWinDays, "dia", "dias")}
                      </strong>{" "}
                      em média.
                    </p>
                  )}
                </div>

                <div>
                  <Subhead>Motivos das perdas</Subhead>
                  {data.lossReasons.length === 0 ? (
                    <p className="text-sm text-text-3">Nenhuma negociação perdida neste período.</p>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="sr-only">
                        <tr>
                          <th scope="col">Motivo</th>
                          <th scope="col">Negociações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.lossReasons.map((r) => (
                          <tr key={r.reason} className="border-b last:border-0">
                            <td className="py-1.5 pr-2">{r.label}</td>
                            <td className="py-1.5 text-right tabular-nums">{r.count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>

            <div>
              <Subhead>Funil atual</Subhead>
              <p className="-mt-1 mb-2 text-xs text-text-3">
                Negociações abertas atualmente, independentemente do período selecionado.
              </p>
              <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:max-w-xl">
                <StatCard label="Valor das negociações abertas" value={money(data.pipeline.openCents)} />
                <StatCard
                  label="Negociações sem valor"
                  value={String(data.pipeline.withoutAmount)}
                  hint={data.pipeline.withoutAmount > 0 ? "fora do valor em aberto" : undefined}
                />
              </div>
              {data.pipeline.otherCurrency > 0 && (
                <p className="mt-3 rounded-md border border-warning-soft bg-warning-tint px-3 py-2 text-xs text-warning-text">
                  {plural(
                    data.pipeline.otherCurrency,
                    "negociação em outra moeda ficou fora do total",
                    "negociações em outras moedas ficaram fora do total",
                  )}
                  .
                </p>
              )}
            </div>

            {data.completeFrom && (
              <p className="text-[11px] text-text-3">
                O tempo é calculado a partir das movimentações registradas desde{" "}
                {new Date(data.completeFrom).toLocaleDateString("pt-BR", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
                . As etapas anteriores foram importadas sem histórico de duração.
              </p>
            )}
          </div>
        )}
      </Section>
    </>
  );
}
