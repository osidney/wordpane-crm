"use client";
import { sources, type ProspectSource } from "@/lib/prospect-source-options";
import { channels } from "@/lib/prospect-cadence";
import { objections, type AttemptMetric } from "@/lib/attempt-review";
import { Metric, MetricGrid } from "@/components/ui/metric";
import { useState } from "react";
import {
  ArrowUpRight,
  ChartNoAxesCombined,
  CalendarClock,
  AlarmClock,
  Banknote,
  BriefcaseBusiness,
  Building2,
  Search,
  Target,
  CircleCheckBig,
  Network,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { usd, when } from "./common";
import s from "./report.module.css";

export type ReportRow = {
  source?: ProspectSource | null;
  searchId: string | null;
  service: string;
  query: string | null;
  location: string | null;
  lastSearchAt: string | null;
  searchCount: number;
  found: number;
  listed: number;
  fresh: number;
  qualified: number;
  discarded: number;
  converted: number;
  meetings: number;
  won: number;
  revenueCents: number | null;
  costUsd: number | null;
  costPerCompanyUsd: number | null;
  costPerQualifiedUsd: number | null;
};
export type ReportData = {
  attempts?: AttemptMetric[];
  cadence?: {
    owner: string | null;
    name: string;
    total: number;
    open: number;
    late: number;
    done: number;
    answers: number;
    wins: number;
    revoked: number;
    discarded: number;
  }[];
  total: ReportRow;
  bySearch: ReportRow[];
  byService: ReportRow[];
  bySource?: ReportRow[];
};
type Status = "new" | "qualified" | "discarded";
type Open = (row: ReportRow, status?: Status) => void;
const money = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});
const unitCost = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 4,
});
const percent = new Intl.NumberFormat("pt-BR", {
  style: "percent",
  maximumFractionDigits: 1,
});
const searches = (n: number) => (n === 1 ? "1 busca" : n + " buscas");
function ResultCard({ row, onOpen }: { row: ReportRow; onOpen: Open }) {
  const states = [
    { label: "Novas", value: row.fresh, status: "new" },
    {
      label: "Qualificadas",
      tone: "qualified",
      value: row.qualified,
      status: "qualified",
    },
    { label: "Descartadas", value: row.discarded, status: "discarded" },
  ] as const;
  return (
    <article className={s.card}>
      <header className={s.cardHead}>
        <div>
          <h3 className={s.metricTitle}>
            {row.source ? (
              <>
                <Network size={17} aria-hidden />
                {sources[row.source] ?? row.source}
              </>
            ) : row.searchId ? (
              row.query
            ) : (
              row.service
            )}
          </h3>
          <p>
            {row.searchId
              ? [row.service, row.location].filter(Boolean).join(" · ")
              : searches(row.searchCount)}
            {row.lastSearchAt && (
              <>
                {" "}
                · {row.searchId ? "" : "Última busca em "}
                {when(row.lastSearchAt)}
              </>
            )}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={!row.listed}
          onClick={() => onOpen(row)}
        >
          Ver empresas <ArrowUpRight size={14} aria-hidden />
        </Button>
      </header>
      <div className={s.breakdown}>
        <div className={s.quantity}>
          <strong>{row.listed}</strong>
          <span>
            {row.listed === 1 ? "empresa na lista" : "empresas na lista"}
          </span>
        </div>
        <div className={s.stages}>
          <div className={s.bar} aria-hidden>
            {states.map((st) => (
              <span
                key={st.status}
                data-stage={st.status}
                style={{ flexGrow: st.value }}
              />
            ))}
          </div>
          <div className={s.legend}>
            {states.map((st) => (
              <button
                key={st.status}
                type="button"
                disabled={!st.value}
                onClick={() => onOpen(row, st.status)}
                aria-label={`Ver empresas ${st.label.toLowerCase()}: ${st.value}`}
              >
                <i data-stage={st.status} />
                {st.label}
                <b>{st.value}</b>
              </button>
            ))}
          </div>
        </div>
      </div>
      <dl className={s.outcomes} data-finance={row.revenueCents !== null}>
        <div>
          <dt>Negociações</dt>
          <dd>{row.converted}</dd>
        </div>
        <div>
          <dt>Reuniões</dt>
          <dd>{row.meetings}</dd>
        </div>
        <div>
          <dt>Vendas</dt>
          <dd>{row.won}</dd>
        </div>
        {row.revenueCents !== null && (
          <div>
            <dt>Receita recebida</dt>
            <dd>{money.format(row.revenueCents / 100)}</dd>
          </div>
        )}
      </dl>
      <div className={s.rate}>
        <span>Conversão em vendas</span>
        <div aria-hidden>
          <i
            style={{
              width:
                (row.converted ? (100 * row.won) / row.converted : 0) + "%",
            }}
          />
        </div>
        <strong>
          {row.converted ? percent.format(row.won / row.converted) : "—"}
        </strong>
      </div>
      <details className={s.detail}>
        <summary>Custos e indicadores</summary>
        <dl>
          <div>
            <dt>Empresas encontradas no histórico</dt>
            <dd>{row.found}</dd>
          </div>
          <div>
            <dt>Empresas retiradas da lista</dt>
            <dd>{row.found - row.listed}</dd>
          </div>
          <div>
            <dt>Qualificadas na lista</dt>
            <dd>
              {row.listed ? percent.format(row.qualified / row.listed) : "—"}
            </dd>
          </div>
          <div>
            <dt>Custo das buscas</dt>
            <dd>{row.costUsd === null ? "Indisponível" : usd(row.costUsd)}</dd>
          </div>
          <div>
            <dt>Custo por empresa encontrada</dt>
            <dd>
              {row.costPerCompanyUsd === null
                ? "—"
                : unitCost.format(row.costPerCompanyUsd)}
            </dd>
          </div>
          <div>
            <dt>Custo por qualificada na lista</dt>
            <dd>
              {row.costPerQualifiedUsd === null
                ? "—"
                : unitCost.format(row.costPerQualifiedUsd)}
            </dd>
          </div>
        </dl>
      </details>
    </article>
  );
}
export function ProspectReport({
  data,
  onOpen,
}: {
  data: ReportData;
  onOpen: Open;
}) {
  const [mode, setMode] = useState<"service" | "search" | "source">("service");
  const [service, setService] = useState("");
  const [source, setSource] = useState("");
  const [sort, setSort] = useState("listed");
  const [limit, setLimit] = useState(10);
  const bySource = data.bySource ?? [];
  const selected =
    mode === "source"
      ? bySource.find((r) => r.source === source)
      : data.byService.find((r) => r.service === service);
  const total = selected || data.total;
  const rows = (
    mode === "source"
      ? bySource
      : mode === "search"
        ? data.bySearch
        : data.byService
  )
    .filter(
      (r) =>
        !selected ||
        (mode === "source"
          ? r.source === selected.source
          : r.service.toLocaleLowerCase("pt-BR") ===
            selected.service.toLocaleLowerCase("pt-BR")),
    )
    .sort((a, b) => {
      if (sort === "revenue")
        return (b.revenueCents ?? 0) - (a.revenueCents ?? 0);
      if (sort === "won") return b.won - a.won;
      if (sort === "cost")
        return (
          (a.costPerCompanyUsd ?? Infinity) - (b.costPerCompanyUsd ?? Infinity)
        );
      return b.listed - a.listed;
    });
  const unattributed = Math.max(
    0,
    data.total.converted - bySource.reduce((n, r) => n + r.converted, 0),
  );
  return (
    <section className={s.report} aria-label="Resultados da prospecção">
      <div className={s.heading}>
        <div>
          <h2>Resultados da prospecção</h2>
          <p>
            {searches(total.searchCount)} ·{" "}
            {selected?.source
              ? sources[selected.source]
              : selected?.service ||
                (mode === "source" ? "Todas as fontes" : "Todos os serviços")}
          </p>
        </div>
        {mode === "source" ? (
          <label>
            Fonte
            <select
              aria-label="Fonte"
              value={selected?.source || ""}
              onChange={(e) => {
                setSource(e.target.value);
                setLimit(10);
              }}
            >
              <option value="">Todas as fontes</option>
              {bySource.map(
                (r) =>
                  r.source && (
                    <option key={r.source} value={r.source}>
                      {sources[r.source] ?? r.source}
                    </option>
                  ),
              )}
            </select>
          </label>
        ) : (
          <label>
            Serviço
            <select
              aria-label="Serviço"
              value={selected?.service || ""}
              onChange={(e) => {
                setService(e.target.value);
                setLimit(10);
              }}
            >
              <option value="">Todos os serviços</option>
              {data.byService.map((r) => (
                <option key={r.service} value={r.service}>
                  {r.service}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <MetricGrid>
        {[
          { label: "Empresas na lista", value: total.listed, Icon: Building2 },
          {
            label: "Qualificadas",
            tone: "qualified",
            value: total.qualified,
            Icon: Target,
          },
          {
            label: "Negociações geradas",
            tone: "converted",
            value: total.converted,
            Icon: BriefcaseBusiness,
          },
          { label: "Vendas", value: total.won, Icon: CircleCheckBig },
          ...(total.revenueCents !== null
            ? [
                {
                  label: "Receita recebida",
                  tone: "revenue",
                  value: money.format(total.revenueCents / 100),
                  Icon: Banknote,
                },
              ]
            : []),
        ].map(({ Icon, label, tone, value }) => (
          <Metric
            key={label}
            label={label}
            icon={Icon}
            value={value}
            tone={
              tone === "revenue"
                ? "amber"
                : tone === "qualified"
                  ? "teal"
                  : undefined
            }
          />
        ))}
      </MetricGrid>
      <div className={s.sectionHead}>
        <h3>
          {mode === "source"
            ? "Resultados por fonte"
            : mode === "service"
              ? "Resultados por serviço"
              : "Resultados por busca"}
        </h3>
        <select
          className={s.sort}
          aria-label="Ordenar resultados"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setLimit(10);
          }}
        >
          <option value="listed">Mais empresas</option>
          <option value="won">Mais vendas</option>
          {total.revenueCents !== null && (
            <option value="revenue">Maior receita</option>
          )}
          <option value="cost">Menor custo por empresa</option>
        </select>
        <div className={s.switch} aria-label="Agrupar resultados">
          {(["service", "source", "search"] as const).map((k) => (
            <button
              type="button"
              key={k}
              aria-pressed={mode === k}
              onClick={() => {
                setMode(k);
                setLimit(10);
              }}
            >
              {k === "source"
                ? "Por fonte"
                : k === "service"
                  ? "Por serviço"
                  : "Por busca"}
            </button>
          ))}
        </div>
      </div>
      {rows.length ? (
        <>
          <div className={s.cards}>
            {rows.slice(0, limit).map((row) => (
              <ResultCard
                key={row.source || row.searchId || row.service}
                row={row}
                onOpen={onOpen}
              />
            ))}
          </div>
          {rows.length > limit && (
            <Button variant="outline" onClick={() => setLimit((v) => v + 10)}>
              Ver mais resultados ({rows.length - limit})
            </Button>
          )}
        </>
      ) : (
        <div className={s.empty}>
          <Search size={22} />
          <strong>
            {mode === "source"
              ? "Nenhuma fonte identificada"
              : "Nenhuma busca para analisar"}
          </strong>
          <p>
            {mode === "source"
              ? "Buscas antigas com várias fontes podem não ter uma origem registrada."
              : "Os resultados aparecerão depois da primeira busca de empresas."}
          </p>
        </div>
      )}
      <div className={s.note}>
        <p>
          Cada empresa conta uma vez em cada grupo e no total. Cada negociação
          pertence a um serviço e à busca que a originou, mesmo após a retirada
          da lista.
        </p>
        {mode === "source" && (
          <p>
            Usamos a primeira fonte registrada em cada descoberta. Negociações
            sem fonte identificada no total geral · {unattributed}.
          </p>
        )}
        <p>
          O custo aparece quando todas as execuções do grupo informam o valor à
          Apify.
        </p>
      </div>
      {!!data.attempts?.length && <AttemptSummary rows={data.attempts} />}
      {!!data.cadence?.length && <CadenceOverview rows={data.cadence} />}
    </section>
  );
}

function CadenceOverview({
  rows,
}: {
  rows: NonNullable<ReportData["cadence"]>;
}) {
  const [limit, show] = useState(6);
  return (
    <section className={s.card} aria-label="Cadências por responsável">
      <header className={s.cardHead}>
        <div>
          <h3 className={s.metricTitle}>
            <CalendarClock size={17} aria-hidden />
            Cadências por responsável
          </h3>
          <p>
            Planos atuais de todos os serviços ·{" "}
            {rows.reduce((n, r) => n + r.total, 0)} no total
          </p>
        </div>
      </header>
      <div className={s.summaryBody}>
        <div className={s.summaryGrid}>
          {rows.slice(0, limit).map((r) => (
            <div className={s.summaryItem} key={r.owner ?? "none"}>
              <div className={s.identity}>
                <strong className="break-words">{r.name}</strong>
                {r.late > 0 && (
                  <span className={s.late}>
                    <AlarmClock size={13} aria-hidden />
                    Em atraso · {r.late}
                  </span>
                )}
              </div>
              <dl className={s.figures}>
                {Object.entries({
                  "Em aberto": r.open,
                  Respostas: r.answers,
                  Vendas: r.wins,
                  Revogações: r.revoked,
                  Descartes: r.discarded,
                  Finalizados: r.done,
                }).map(([label, n]) => (
                  <div key={label}>
                    <dt className="text-xs">{label}</dt>
                    <dd className="text-base font-semibold tabular-nums">
                      {n}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
        {rows.length > limit && (
          <Button variant="outline" onClick={() => show(limit + 6)}>
            Ver mais responsáveis
          </Button>
        )}
        <p className={s.note}>
          Atrasos estão incluídos em aberto. As vendas refletem a situação da
          empresa, independentemente da origem.
        </p>
      </div>
    </section>
  );
}

const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
function AttemptSummary({ rows }: { rows: AttemptMetric[] }) {
  const total = rows.reduce((sum, r) => sum + r.attempts, 0);
  const [limit, more] = useState(6);
  return (
    <section className={s.card} aria-label="Desempenho por canal">
      <header className={s.cardHead}>
        <div>
          <h3 className={s.metricTitle}>
            <ChartNoAxesCombined size={17} aria-hidden />
            Atendimentos por canal e especialista
          </h3>
          <p>
            Histórico da equipe · todos os serviços · {total}{" "}
            {total === 1 ? "tentativa" : "tentativas"}
          </p>
        </div>
      </header>
      <div className={s.summaryBody}>
        <div className={s.summaryGrid}>
          {rows.slice(0, limit).map((row, index) => (
            <article key={index} className={s.summaryItem}>
              <header className={s.identity}>
                <strong className="break-words">{row.actor}</strong>
                <span className={s.channel}>{channels[row.channel]}</span>
              </header>
              <p className={s.note}>{row.agent}</p>
              <dl className={s.figures}>
                {Object.entries({
                  Tentativas: row.attempts,
                  Atendimentos: row.answered,
                  Objeções: row.objections,
                  "Descadastros ativos": row.refusals,
                  "Vendas atribuídas": row.sales,
                  Conversão: row.answered
                    ? (row.sales / row.answered).toLocaleString("pt-BR", {
                        style: "percent",
                        maximumFractionDigits: 1,
                      })
                    : "—",
                }).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs">{k}</dt>
                    <dd className="font-semibold tabular-nums">{v}</dd>
                  </div>
                ))}
              </dl>
              {row.categories.length > 0 && (
                <p className={s.note}>
                  Objeções ·{" "}
                  {row.categories
                    .map((k) => objections[k as keyof typeof objections])
                    .join(", ")}
                </p>
              )}
              <div className={s.costs}>
                {row.attempts > row.pending && (
                  <strong>Custo confirmado · {brl(row.finalCents)}</strong>
                )}
                {row.pending > 0 && (
                  <p className={s.pending}>
                    Custo pendente em {row.pending} de {row.attempts}
                  </p>
                )}
                {row.pending > row.unknown && (
                  <p>
                    Estimativa dos pendentes com tarifa · {brl(row.estimated)}
                  </p>
                )}
                {row.unknown > 0 && <p>{row.unknown} sem estimativa</p>}
              </div>
            </article>
          ))}
        </div>
        {limit < rows.length && (
          <Button variant="outline" onClick={() => more(limit + 6)}>
            Ver mais atendimentos
          </Button>
        )}
        <details className={s.note}>
          <summary className={s.method}>
            Como os indicadores são calculados
          </summary>
          <p>
            O atendimento conta uma resposta confirmada pelo canal ou registrada
            pela equipe. O especialista e a objeção são informados na revisão da
            tentativa. Um descadastro ativo fica associado à última tentativa no
            mesmo canal anterior à recusa.
          </p>
          <p>
            Cada negociação conta uma vez, pelo último atendimento nos 30 dias
            anteriores ao ganho registrado. Exigimos vínculo com a negociação na
            tentativa. A conversão divide vendas atribuídas por atendimentos. A
            atribuição é uma estimativa, sem comprovação de causalidade.
          </p>
        </details>
      </div>
    </section>
  );
}
