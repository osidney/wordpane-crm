"use client";
import { rate } from "@/lib/paid-dashboard";
import { MousePointerClick, Eye, Target } from "lucide-react";
import { GoogleAdsIcon } from "./google-ads-icon";
import { useId, useState, type ReactNode } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ChartPie,
  ChartSpline,
  CircleDollarSign,
  TrendingUp,
  Trophy,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { providers, providerNames } from "@/lib/marketing";
import type { Metrics, MarketingReport, Provider } from "@/lib/marketing";
import s from "./marketing.module.css";

export const green = "var(--accent)",
  blue = "#3779df",
  purple = "#8457d9",
  orange = "#cf7625",
  teal = "#008e95";
export const num = (n: number, digits = 0) =>
  n.toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
export const currency =
  (code: string) =>
  (n: number, precise = false) =>
    n.toLocaleString("pt-BR", {
      style: "currency",
      currency: code,
      minimumFractionDigits: precise || !Number.isInteger(n) ? 2 : 0,
      maximumFractionDigits: 2,
    });
export const pct = (n: number, d: number) =>
  d > 0 ? num((100 * n) / d, 1) + "%" : "—";
export const roas = (m: Metrics) =>
  m.spend > 0 ? num(m.revenue / m.spend, 2) + "x" : "—";
export function date(d: string) {
  return d.slice(0, 10).split("-").reverse().join("/");
}
const palette: Record<Provider, string> = {
  google: green,
  meta: blue,
  tiktok: "#0f9d9e",
  linkedin: "#0a66c2",
  pinterest: "#e60023",
  amazon: "#e88a00",
  microsoft: "#8b5cf6",
  openai: "#627c57",
  x: "#737373",
};
export function Brand({ provider }: { provider: Provider }) {
  if (provider !== "google" && provider !== "meta")
    return <span className={s.platform}>{providerNames[provider]}</span>;
  return (
    <span className={s.platform}>
      {provider === "meta" ? (
        <>
          <svg width={20} height={20} aria-hidden viewBox="0 0 24 24">
            <path
              fill="none"
              stroke="#087aff"
              strokeWidth="3.2"
              d="M12 12C9 7 8 5 6 5C1 5 -1 19 4 19C9 19 13 5 17 5C22 5 25 19 20 19C16 19 14 15 12 12Z"
            />
          </svg>
          Meta Ads
        </>
      ) : (
        <>
          <GoogleAdsIcon />
          Google Ads
        </>
      )}
    </span>
  );
}
export function Head({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: LucideIcon;
  children?: ReactNode;
}) {
  return (
    <div className={s.head}>
      <h2>
        <span className={s.ico}>
          <Icon size={17} />
        </span>
        {title}
      </h2>
      {children}
    </div>
  );
}
export function Bar({
  name,
  right,
  value,
  color = green,
}: {
  name: string;
  right: string;
  value: number;
  color?: string;
}) {
  return (
    <div>
      <div className={s.between}>
        <span>{name}</span>
        <strong>{right}</strong>
      </div>
      <div className={s.bar}>
        <i
          style={{
            background: color,
            width: Math.min(100, Math.max(0, 100 * value)) + "%",
          }}
        />
      </div>
    </div>
  );
}
export function Ring({
  value,
  label,
  fraction,
  background,
  other = "var(--border)",
}: {
  value: string;
  label: string;
  fraction: number;
  background?: string;
  other?: string;
}) {
  return (
    <div
      className={s.ring}
      style={{
        background:
          background ??
          `conic-gradient(${green} ${fraction * 100}%,${other} 0)`,
      }}
    >
      <div>
        <b>{value}</b>
        <small>{label}</small>
      </div>
    </div>
  );
}
export function Channels({ data }: { data: MarketingReport }) {
  const money = currency(data.currency),
    parts = providers
      .filter((p) => data.campaigns.some((c) => c.provider === p))
      .map((provider) => {
        const rows = data.campaigns.filter((c) => c.provider === provider);
        return {
          provider,
          spend: rows.reduce((a, x) => a + x.spend, 0),
          revenue: rows.reduce((a, x) => a + x.revenue, 0),
          leads: rows.reduce((a, x) => a + x.leads, 0),
          sales: rows.reduce((a, x) => a + x.sales, 0),
        };
      });
  const spent = data.totals.spend;
  let cursor = 0;
  const segments = parts.map((m) => {
    const start = cursor;
    cursor += spent ? (100 * m.spend) / spent : 0;
    return palette[m.provider] + " " + start + "% " + cursor + "%";
  });
  return (
    <section className={s.card}>
      <Head title="Investimento por canal" icon={ChartPie} />
      <div className={s.between} style={{ justifyContent: "space-evenly" }}>
        <Ring
          value={money(spent)}
          label="Investidos"
          fraction={0}
          background={
            spent && segments.length
              ? "conic-gradient(" + segments.join(",") + ")"
              : undefined
          }
        />
        <div className={s.stack}>
          {parts.map((m) => (
            <div key={m.provider}>
              <div className={s.row}>
                <i
                  className={s.dot}
                  style={{ background: palette[m.provider] }}
                />
                <Brand provider={m.provider} />
              </div>
              <p>
                {money(m.spend)} · {pct(m.spend, spent)}
              </p>
            </div>
          ))}
        </div>
      </div>
      {parts.map((m) => (
        <div className={s.between + " " + s.line} key={m.provider}>
          <Brand provider={m.provider} />
          <small>
            {m.leads} {m.leads === 1 ? "lead" : "leads"} · {m.sales}{" "}
            {m.sales === 1 ? "venda" : "vendas"}
          </small>
          <span className={s.badge} title="ROAS">
            {m.spend ? num(m.revenue / m.spend, 2) + "x" : "—"}
          </span>
        </div>
      ))}
    </section>
  );
}
function spark(values: number[]) {
  const max = Math.max(...values, 1);
  return values
    .map((v, i) =>
      [(i * 80) / (values.length - 1), 29 - (v / max) * 26].join(","),
    )
    .join(" ");
}
export function Kpis({
  data,
  campaign,
  traffic = false,
}: {
  data: MarketingReport;
  campaign?: Metrics;
  traffic?: boolean;
}) {
  const money = currency(data.currency),
    m = campaign ?? data.totals,
    metrics: [
      string,
      LucideIcon,
      string,
      (x: Metrics) => number | null,
      string,
    ][] = traffic
      ? [
          ["Impressões", Eye, green, (x) => x.impressions, num(m.impressions)],
          ["Cliques", MousePointerClick, blue, (x) => x.clicks, num(m.clicks)],
          [
            "CTR",
            Target,
            purple,
            (x) => rate(x, "CTR"),
            formatRate(m, "CTR", money),
          ],
          [
            "CPC",
            Wallet,
            orange,
            (x) => rate(x, "CPC"),
            formatRate(m, "CPC", money),
          ],
          [
            "CPM",
            CircleDollarSign,
            teal,
            (x) => rate(x, "CPM"),
            formatRate(m, "CPM", money),
          ],
        ]
      : [
          ["Investimento", Wallet, blue, (x) => x.spend, money(m.spend)],
          ["Leads gerados", UsersRound, purple, (x) => x.leads, num(m.leads)],
          ["Vendas", Trophy, orange, (x) => x.sales, num(m.sales)],
          [
            "Receita atribuída",
            CircleDollarSign,
            green,
            (x) => x.revenue,
            money(m.revenue),
          ],
          [
            "ROAS",
            TrendingUp,
            teal,
            (x) => (x.spend ? x.revenue / x.spend : null),
            roas(m),
          ],
        ];
  return (
    <div className={s.metrics}>
      {metrics.map(([name, Icon, color, get, value]) => {
        const prev = get(data.previous),
          now = get(m),
          delta =
            data.comparable === true && prev && now !== null
              ? (100 * (now - prev)) / prev
              : null,
          points = data.daily.map(get);
        return (
          <div className={s.card} key={name}>
            <div className={s.metricName}>
              <span
                className={s.ico}
                style={{
                  color,
                  background:
                    "color-mix(in srgb," + color + " 11%,transparent)",
                }}
              >
                <Icon size={16} />
              </span>
              {name}
            </div>
            <div className={s.value}>{value}</div>
            {!campaign && (
              <div className={s.between}>
                {delta !== null ? (
                  <span
                    className={s.delta}
                    style={{
                      color:
                        name === "Investimento"
                          ? "var(--text-2)"
                          : (
                                ["CPC", "CPM"].includes(name)
                                  ? delta > 0
                                  : delta < 0
                              )
                            ? "var(--danger-text)"
                            : undefined,
                    }}
                    title="Variação ante o período anterior"
                  >
                    {delta > 0 ? (
                      <ArrowUpRight size={15} />
                    ) : (
                        ["CPC", "CPM"].includes(name) ? delta > 0 : delta < 0
                      ) ? (
                      <ArrowDownRight size={15} />
                    ) : null}
                    {delta > 0 ? "+" : ""}
                    {num(delta, 1)}%
                  </span>
                ) : (
                  <small>Sem base</small>
                )}
                {points.length > 1 &&
                  points.every((v): v is number => v !== null) && (
                    <svg
                      aria-hidden
                      className={s.spark}
                      viewBox="0 0 80 31"
                      preserveAspectRatio="none"
                    >
                      <polyline
                        points={spark(points)}
                        stroke={color}
                        strokeWidth="2"
                        strokeLinejoin="round"
                        fill="none"
                      />
                    </svg>
                  )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
function formatRate(m: Metrics, k: string, money: ReturnType<typeof currency>) {
  const v = rate(m, k);
  return v === null ? "—" : k === "CTR" ? num(v, 2) + "%" : money(v, true);
}
export function Chart({
  data,
  initial = 0,
}: {
  data: MarketingReport;
  initial?: number;
}) {
  const [mode, set] = useState(initial),
    [active, highlight] = useState<number | null>(null),
    id = useId(),
    money = currency(data.currency);
  const metric = ["", "", "CTR", "CPC", "CPM", "CPL"][mode] || "";
  const labels = metric
    ? [metric]
    : mode === 1
      ? ["Leads", "Qualificados"]
      : ["Receita atribuída", "Investimento"];
  const series = data.daily.map((x) =>
    metric
      ? [rate(x, metric)]
      : mode === 1
        ? [x.leads, x.qualified]
        : [x.revenue, x.spend],
  );
  const peak = Math.max(0, ...series.flat().map((x) => x ?? 0)),
    max =
      peak > 0
        ? peak < 4
          ? Math.ceil(peak * 10) / 10
          : Math.ceil(peak / 4) * 4
        : 1;
  const colors = [green, blue].slice(0, labels.length);
  const caption = (j: number) =>
    date(data.daily[j]!.date) +
    " · " +
    series[j]!.map(
      (v, i) =>
        labels[i] +
        " " +
        (metric
          ? formatRate(data.daily[j]!, metric, money)
          : mode === 1
            ? num(v!)
            : money(v!)),
    ).join(" · ");
  function plot(small: boolean) {
    const w = small ? 325 : 640,
      h = small ? 184 : 207,
      left = 46,
      step = (w - left - 18) / Math.max(1, series.length - 1),
      x = (i: number) => left + step * i,
      y = (v: number) => h - 24 - ((h - 36) * v) / max;
    const stride = Math.ceil(series.length / (small ? 4 : 8));
    return (
      <svg
        className={s.chart + " " + (small ? s.chartSmall : s.chartLarge)}
        viewBox={`0 0 ${w} ${h}`}
        aria-label={labels.join(" e ")}
      >
        <defs>
          <linearGradient id={id + small} x2="0" y2="1">
            <stop stopColor={green} stopOpacity=".18" />
            <stop offset="1" stopColor={green} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <line
              x1={left}
              x2={w - 18}
              y1={y((i * max) / 4)}
              y2={y((i * max) / 4)}
              stroke="var(--border)"
              strokeDasharray="4 4"
            />
            <text
              x={left - 6}
              y={y((i * max) / 4) + 4}
              textAnchor="end"
              fill="currentColor"
              fontSize={11}
            >
              {((i * max) / 4).toLocaleString("pt-BR", { notation: "compact" })}
            </text>
          </g>
        ))}
        {colors.map((color, i) => {
          const path = series
            .map((d, j) =>
              d[i] == null
                ? ""
                : (series[j - 1]?.[i] != null ? "L" : "M") +
                  x(j) +
                  " " +
                  y(d[i]!),
            )
            .join(" ");
          return (
            <g key={i}>
              {!metric && !i && path && (
                <path
                  d={
                    path +
                    " L" +
                    x(series.length - 1) +
                    " " +
                    y(0) +
                    " L" +
                    left +
                    " " +
                    y(0) +
                    " Z"
                  }
                  fill={`url(#${id + small})`}
                />
              )}
              <path
                d={path}
                fill="none"
                stroke={color}
                strokeWidth={2.4}
                strokeLinejoin="round"
              />
            </g>
          );
        })}
        {series.map((d, j) => (
          <g key={j}>
            {j % stride === 0 && (
              <text
                x={x(j)}
                y={h - 3}
                textAnchor="middle"
                fill="currentColor"
                fontSize="11"
              >
                {date(data.daily[j]!.date).slice(0, 5)}
              </text>
            )}
            {(active === j ||
              (series.length <= 31 && !small) ||
              j % stride === 0 ||
              !!metric) &&
              d.map(
                (v, i) =>
                  v !== null && (
                    <circle
                      key={i}
                      cx={x(j)}
                      cy={y(v)}
                      r={active === j ? 4 : 2.6}
                      stroke={colors[i]}
                      fill="var(--bg-raised)"
                      strokeWidth={1.7}
                    />
                  ),
              )}
            <rect
              x={x(j) - Math.min(16, step / 2)}
              width={Math.min(32, step)}
              height={h - 17}
              fill="transparent"
              onPointerMove={() => highlight(j)}
              onPointerDown={() => highlight(j)}
              onPointerLeave={() => highlight(null)}
            />
          </g>
        ))}
      </svg>
    );
  }
  return (
    <section className={s.card + " " + s.figure}>
      <Head
        title={
          metric
            ? "Evolução de " + metric
            : mode === 1
              ? "Evolução dos leads"
              : "Investimento e receita"
        }
        icon={ChartSpline}
      >
        <select
          aria-label="Gráfico"
          value={mode}
          onChange={(e) => set(Number(e.target.value))}
        >
          <option value={0}>Financeiro</option>
          <option value={1}>Leads</option>
          {["CTR", "CPC", "CPM", "CPL"].map((n, i) => (
            <option key={n} value={2 + i}>
              {n}
            </option>
          ))}
        </select>
      </Head>
      {series.length ? (
        <>
          {plot(false)}
          {plot(true)}
          <div className={s.between}>
            {labels.map((l, i) => (
              <small key={l}>
                <i className={s.dot} style={{ background: colors[i] }} />
                {l}
              </small>
            ))}
            <small>
              {date(data.start)} – {date(data.end)}
            </small>
          </div>
          <label className={s.stack}>
            <small>
              {caption(
                active !== null && series[active] ? active : series.length - 1,
              )}
            </small>
            <input
              type="range"
              min="0"
              max={series.length - 1}
              value={active ?? series.length - 1}
              aria-label="Consultar dia no gráfico"
              className="sr-only focus:not-sr-only"
              onChange={(e) => highlight(Number(e.target.value))}
            />
          </label>
        </>
      ) : (
        <p className={s.empty}>Nenhuma métrica diária disponível.</p>
      )}
    </section>
  );
}
