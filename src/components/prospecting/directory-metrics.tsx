import {
  ArrowUpRight,
  BadgeCheck,
  Building2,
  Clock3,
  Sparkles,
} from "lucide-react";
import v from "./directory.module.css";

export type MetricRow = {
  age: number;
  saved: number;
  qualified: number;
  due: number;
};
type Metric = Exclude<keyof MetricRow, "age">;
const metrics = [
  ["saved", Building2, "Empresas salvas", "Na lista atual"],
  ["qualified", BadgeCheck, "Qualificadas", "Na lista atual"],
  ["due", Clock3, "Retornos para hoje", "Até o fim do dia"],
] as const;

function Trend({ rows, metric }: { rows: MetricRow[]; metric: Metric }) {
  const series = Array.from(
    { length: 7 },
    (_, i) => rows.find((r) => r.age === 6 - i)?.[metric] ?? 0,
  );
  const max = Math.max(...series);
  if (!max) return null;
  const points = series
    .map((n, i) => `${i * 19 + 3},${42 - (n * 36) / max}`)
    .join(" ");
  return (
    <svg viewBox="0 0 120 52" aria-hidden="true">
      <title>{`Por dia de cadastro nos últimos 7 dias · ${series.join(" / ")}`}</title>
      <defs>
        <linearGradient id={`prospect-${metric}`} x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".24" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon
        points={`3,52 ${points} 117,52`}
        fill={`url(#prospect-${metric})`}
      />
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth="3"
      />
    </svg>
  );
}

export function DirectoryMetrics({
  rows,
  removed,
  focus,
  select,
  suggestion,
  review,
  onSuggest,
}: {
  rows?: MetricRow[];
  removed: boolean;
  focus: string;
  select: (metric: Metric) => void;
  suggestion?: string;
  review: boolean;
  onSuggest: () => void;
}) {
  return (
    <div className={v.metrics}>
      {metrics.map(([key, Icon, label, detail]) => (
        <button
          type="button"
          key={key}
          className={v.metric}
          data-metric={key}
          aria-pressed={focus === key}
          onClick={() => select(key)}
        >
          <span>
            <Icon size={18} />
            {removed && key === "saved" ? "Retiradas" : label}
          </span>
          <strong>
            {rows
              ? rows.reduce((sum, r) => sum + r[key], 0).toLocaleString("pt-BR")
              : "—"}
          </strong>
          <small>{detail}</small>
          {rows && <Trend rows={rows} metric={key} />}
        </button>
      ))}
      <button type="button" className={v.insight} onClick={onSuggest}>
        <span>
          <Sparkles size={18} />
          {review ? "Revisão de abordagem" : "Assistente de IA"}
        </span>
        <strong>
          {suggestion ? "Comece por " + suggestion : "Encontre novas empresas"}
        </strong>
        <small>
          {suggestion
            ? review
              ? "Revisar abordagem"
              : "Criar abordagem com IA"
            : "Buscar empresas"}{" "}
          <ArrowUpRight size={15} />
        </small>
      </button>
    </div>
  );
}
