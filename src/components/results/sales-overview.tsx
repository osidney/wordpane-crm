"use client";

import { useId, useState, type CSSProperties, type ReactNode } from "react";
import {
  ArrowUpRight,
  ArrowDownRight,
  ArrowRight,
  ChartLine,
  ChartNoAxesCombined,
  ChartPie,
  ChevronDown,
  CirclePercent,
  Filter as FunnelIcon,
  Trophy,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import {
  delta,
  rate,
  MIN_SAMPLE,
  type SalesBlockDto,
  type SalesOverview,
  type SalesTrendPoint,
} from "@/lib/analytics";
import { formatMoneyCents } from "@/lib/money";
import { Funnel } from "./funnel";
import { ContactAvatar } from "@/components/avatar";
import { CrmDialog } from "@/components/ui/crm-dialog";
import styles from "./sales-overview.module.css";

const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const day = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
const month = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });
function bucket(value: string) {
  const monthly = value.length === 7;
  return (monthly ? month : day)
    .format(new Date((monthly ? value + "-01" : value) + "T12:00:00Z"))
    .replace(" de ", " ")
    .replace(".", "");
}
const br = (date: string) => date.split("-").reverse().join("/");
const money = (cents: number | null, currency: string) =>
  formatMoneyCents(cents, currency)?.replace(/,00$/, "") ?? "—";
const palette = [
  "var(--accent)",
  "var(--info)",
  "var(--warning)",
  "var(--wp-teal)",
  "var(--wp-violet)",
  "var(--text-2)",
];
const tone = (index: number) => ({ "--sales-tone": palette[index] }) as CSSProperties;

function points(values: number[], peak: number, width: number, height: number) {
  return values
    .map((value, i) =>
      [
        values.length === 1 ? width : (width * i) / (values.length - 1),
        height - (height * value) / peak,
      ].join(","),
    )
    .join(" ");
}

function Metric({
  icon: Icon,
  title,
  value,
  trend,
  previous,
  current,
  info,
  index,
  unit = "",
}: {
  icon: LucideIcon;
  title: string;
  value: string;
  trend: (number | null)[];
  previous: number | null;
  current: number | null;
  info?: string;
  index: number;
  unit?: string;
}) {
  const id = useId();
  const diff =
    previous === null || current === null ? null : unit ? current - previous : delta({ previous, current });
  const Arrow = diff === null || diff === 0 ? ArrowRight : diff > 0 ? ArrowUpRight : ArrowDownRight;
  const values = trend.filter((v) => v !== null);
  const path = points(values, Math.max(...values, 1), 88, 34);
  return (
    <article className={styles.metric} style={tone(index)}>
      <h3>
        <Icon size={17} aria-hidden />
        {title}
      </h3>
      <strong>{value}</strong>
      <div>
        <small>
          {diff !== null ? (
            <span data-direction={Math.sign(diff)}>
              <Arrow size={14} aria-hidden />
              {diff > 0 ? "+" : ""}
              {diff}
              {unit || "%"} <span>vs. anterior</span>
            </span>
          ) : (
            <span>{previous === 0 ? "Sem base anterior" : "Sem comparação"}</span>
          )}
          {info && <span>{info}</span>}
        </small>
        {values.length > 1 && values.some(Boolean) && (
          <svg viewBox="0 -2 88 39" aria-hidden>
            <defs>
              <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="currentColor" stopOpacity=".24" />
                <stop offset="1" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon points={`0,37 ${path} 88,37`} fill={`url(#${id})`} />
            <polyline
              points={path}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </div>
    </article>
  );
}

function Trend({
  current,
  previous,
  period,
  currency,
}: {
  current: SalesTrendPoint[];
  previous: SalesTrendPoint[];
  period: SalesBlockDto["period"];
  currency: string;
}) {
  const fill = useId();
  const [cursor, focus] = useState<number>();
  const index = Math.min(cursor ?? current.length - 1, current.length - 1);
  const selected = current[index];
  const count = current.at(-1)?.cents === 0 && previous.at(-1)?.cents === 0;
  const value = (row: SalesTrendPoint) => (count ? row.won : row.cents);
  const formatted = (row: SalesTrendPoint) => (count ? String(row.won) : money(row.cents, currency));
  const max = Math.max(1, ...current.map(value), ...previous.map(value));
  const step = 10 ** Math.floor(Math.log10(max));
  const peak = count && max > 4 ? Math.ceil(max / 4) * 4 : Math.ceil(max / step) * step;
  const currentLine = points(current.map(value), peak, 600, 200);
  const oldLine = points(previous.map(value), peak, 600, 200);
  const marks = Array.from({ length: Math.min(current.length, 5) }, (_, i) =>
    current.length < 5 ? i : Math.round(((current.length - 1) * i) / 4),
  );
  if (!selected) return null;
  const x = current.length === 1 ? 100 : (index * 100) / (current.length - 1);
  const y = 100 - (value(selected) * 100) / peak;
  return (
    <div className={styles.trend}>
      <div className={styles.legend}>
        <span>
          {br(period.from)} – {br(period.to)}
        </span>
        <span>
          {br(period.previousFrom)} – {br(period.previousTo)}
        </span>
      </div>
      <div className={styles.plot}>
        <div className={styles.yaxis}>
          {Array.from({ length: Math.min(peak, 4) + 1 }, (_, i) => {
            const tick = peak - (i * peak) / Math.min(peak, 4);
            return <span key={i}>{count ? Math.round(tick) : compact.format(tick / 100)}</span>;
          })}
        </div>
        <div
          className={styles.graph}
          style={{ "--division": 100 / Math.min(peak, 4) + "%" } as CSSProperties}
        >
          <svg preserveAspectRatio="none" viewBox="0 0 600 200" aria-hidden>
            <defs>
              <linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="currentColor" stopOpacity=".23" />
                <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
              </linearGradient>
            </defs>
            <polygon points={`0,200 ${currentLine} 600,200`} fill={`url(#${fill})`} />
            <polyline
              points={oldLine}
              fill="none"
              stroke="var(--text-3)"
              strokeDasharray="5 6"
              strokeWidth="2"
              opacity=".68"
              vectorEffect="non-scaling-stroke"
            />
            <polyline
              points={currentLine}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <span className={styles.marker} style={{ left: x + "%", top: y + "%" }} aria-hidden />
          <output
            aria-hidden
            className={styles.pointValue}
            style={{ left: x + "%", top: y + "%", transform: `translate(-${x}%, calc(-100% - 12px))` }}
          >
            {cursor !== undefined && bucket(selected.bucket) + " · "}
            {formatted(selected)}
          </output>
          <input
            type="range"
            min={0}
            max={current.length - 1}
            value={index}
            aria-label="Vendas acumuladas por período"
            aria-valuetext={bucket(selected.bucket) + " · " + formatted(selected)}
            onChange={(e) => focus(Number(e.target.value))}
            onPointerMove={(e) => {
              if (e.pointerType !== "mouse") return;
              const rect = e.currentTarget.getBoundingClientRect();
              focus(Math.max(0, Math.round(((current.length - 1) * (e.clientX - rect.left)) / rect.width)));
            }}
            onPointerLeave={(e) => {
              if (e.currentTarget !== document.activeElement) focus(undefined);
            }}
            onBlur={() => focus(undefined)}
          />
          <div className={styles.xaxis}>
            {marks.map((i) => (
              <span key={i}>{bucket(current[i]!.bucket)}</span>
            ))}
          </div>
        </div>
      </div>
      <p>
        {count ? "Quantidade de vendas" : "Vendas em " + currency} · Acumulado{" "}
        {period.granularity === "month" ? "por mês" : "por dia"}
      </p>
    </div>
  );
}

function SourceChart({ rows, total }: { rows: NonNullable<SalesOverview["sources"]>; total: number }) {
  if (!total) return <p className={styles.empty}>Nenhuma venda registrada no período.</p>;
  let offset = 0;
  const arcs = rows.map((r, i) => {
    const start = offset;
    offset += (100 * r.won) / total;
    return `${palette[i]} ${start}% ${offset}%`;
  });
  return (
    <div className={styles.pie}>
      <div className={styles.donut} style={{ background: `conic-gradient(${arcs.join(",")})` }}>
        <strong>{total}</strong>
        {total === 1 ? "venda" : "vendas"}
      </div>
      <ol>
        {rows.map(({ label, won }, i) => (
          <li key={label} style={tone(i)}>
            <span>{label}</span>
            <strong>{won}</strong>
            <span>{rate(won, total).value}%</span>
          </li>
        ))}
      </ol>
      {total < MIN_SAMPLE && <small className={styles.smallSample}>Amostra pequena</small>}
    </div>
  );
}

function Panel({
  title,
  icon: Icon,
  children,
  action,
  label,
  extra,
}: {
  title: string;
  icon: LucideIcon;
  children: ReactNode;
  action?: () => void;
  label?: string;
  extra?: ReactNode;
}) {
  return (
    <section className={styles.card}>
      <header>
        <h3>
          <Icon size={17} aria-hidden />
          {title}
        </h3>
        {extra}
        {action && (
          <button type="button" aria-haspopup="dialog" onClick={action}>
            {label} <ArrowRight size={15} aria-hidden />
          </button>
        )}
      </header>
      {children}
    </section>
  );
}

export function SalesDashboard({
  data,
  currency,
  overview,
  onSources,
}: {
  data: SalesBlockDto;
  currency: string;
  overview: SalesOverview;
  onSources?: () => void;
}) {
  const { kpis, period } = data;
  const { current, previous, sources, operators } = overview;
  const former = previous.at(-1);
  const [open, show] = useState<"trend" | "operators" | "funnel" | null>(null);
  const [funnelId, choose] = useState("");
  const funnels = data.funnels ?? [{ id: "principal", name: "Principal", steps: data.funnel }];
  const funnel = funnels.find((f) => f.id === funnelId) ?? funnels[0];
  const peak = Math.max(0, ...(funnel?.steps.map((s) => s.reached) ?? []));
  const winRate = kpis.winRate;
  const operatorList = operators?.length ? (
    <ol className={styles.operators}>
      {operators.map((o, i) => (
        <li key={i}>
          <ContactAvatar name={o.name || "Sem responsável"} seed={o.name || "unknown"} size="sm" />
          <span>{o.name || "Sem responsável"}</span>
          <small>
            {o.won} {o.won === 1 ? "venda" : "vendas"}
          </small>
          <b>{money(o.cents, currency)}</b>
        </li>
      ))}
    </ol>
  ) : (
    <p className={styles.empty}>Nenhuma venda registrada neste período.</p>
  );
  const { wonCents, won } = kpis;
  return (
    <div className={styles.dashboard}>
      <section className={styles.metrics} aria-label="Indicadores de vendas">
        <Metric
          index={0}
          icon={ChartNoAxesCombined}
          title="Valor em vendas"
          value={money(wonCents.current, currency)}
          current={wonCents.current}
          previous={wonCents.previous}
          trend={current.map((r) => r.cents)}
        />
        <Metric
          index={1}
          icon={Trophy}
          title="Vendas ganhas"
          value={String(won.current)}
          current={won.current}
          previous={won.previous}
          trend={current.map((r) => r.won)}
        />
        <Metric
          index={2}
          icon={CirclePercent}
          title="Taxa de fechamento"
          value={winRate.value === null ? "—" : winRate.value + "%"}
          current={winRate.value}
          previous={former?.winRate.value ?? null}
          unit=" p.p."
          trend={current.map((r) => r.winRate.value)}
          info={
            winRate.sample
              ? `${winRate.sample} ${winRate.sample === 1 ? "caso" : "casos"}${winRate.reliable ? "" : " · amostra pequena"}`
              : "Sem fechamentos"
          }
        />
        <Metric
          index={3}
          icon={Wallet}
          title="Ticket médio"
          value={money(kpis.avgTicketCents, currency)}
          current={kpis.avgTicketCents}
          previous={former?.average ?? null}
          trend={current.map((r) => r.average)}
        />
      </section>
      <div className={styles.top}>
        <Panel icon={ChartLine} title="Evolução das vendas" action={() => show("trend")} label="Ver dados">
          <Trend current={current} previous={previous} period={period} currency={currency} />
        </Panel>
        {sources && (
          <Panel
            title="Origem das vendas"
            icon={ChartPie}
            extra={
              onSources && (
                <button type="button" onClick={onSources}>
                  Ver anúncios <ArrowRight size={15} aria-hidden />
                </button>
              )
            }
          >
            <SourceChart rows={sources} total={won.current} />
          </Panel>
        )}
      </div>
      <div className={styles.bottom}>
        <Panel
          icon={FunnelIcon}
          title="Conversão do funil"
          action={funnel ? () => show("funnel") : undefined}
          label="Ver etapas"
        >
          <div className={styles.steps}>
            {funnels.length > 1 && (
              <label>
                <select
                  aria-label="Funil em destaque"
                  value={funnel?.id ?? ""}
                  onChange={(e) => choose(e.target.value)}
                >
                  {funnels.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} aria-hidden />
              </label>
            )}
            {funnel && peak > 0 ? (
              <ol>
                {funnel.steps.map((s, i) => (
                  <li key={s.stageId ?? i}>
                    <span>{s.name}</span>
                    <i aria-hidden>
                      <i style={{ width: (s.reached * 100) / peak + "%" }} />
                    </i>
                    <strong>{s.reached}</strong>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={styles.empty}>Nenhum lead do período registrado neste funil.</p>
            )}
            <small>Leads criados no período que alcançaram cada etapa.</small>
          </div>
        </Panel>
        {operators && (
          <Panel
            title="Vendas por pessoa"
            icon={UsersRound}
            action={operators.length ? () => show("operators") : undefined}
            label="Ver equipe"
          >
            {operatorList}
          </Panel>
        )}
      </div>
      {open === "trend" && (
        <CrmDialog title="Evolução das vendas" icon={ChartLine} onClose={() => show(null)}>
          <div className={styles.breakdown}>
            {[current, previous].map((rows, i) => (
              <table key={i}>
                <caption>{i === 0 ? "Período atual" : "Período anterior"} · Acumulado</caption>
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Vendas</th>
                    <th>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.bucket}>
                      <td>{bucket(r.bucket)}</td>
                      <td>{r.won}</td>
                      <td>{money(r.cents, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          </div>
        </CrmDialog>
      )}
      {open === "operators" && (
        <CrmDialog
          title="Vendas por pessoa"
          icon={UsersRound}
          onClose={() => show(null)}
          description="Pessoa que registrou o fechamento. Vendas automáticas ou sem operador identificado aparecem em Sem responsável."
        >
          {operatorList}
        </CrmDialog>
      )}
      {open === "funnel" && funnel && (
        <CrmDialog
          title={funnel.name}
          icon={FunnelIcon}
          onClose={() => show(null)}
          description="Avanço para a próxima etapa entre os leads que chegaram a cada etapa."
        >
          <Funnel steps={funnel.steps} />
        </CrmDialog>
      )}
    </div>
  );
}
