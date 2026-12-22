"use client";
import {
  useState,
  useRef,
  useEffect,
  createContext,
  useContext,
  type ReactNode,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Sparkles, WandSparkles, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { analyzeInstagramPerformance } from "@/server/instagram/automation-suggestion";
import { instagramWorkspaceHref } from "@/lib/instagram-automations";
import { mediaRequest } from "@/lib/instagram-media-request";
import { instagramAutomationEndpoint } from "./actions";
import type { InstagramPostOption } from "@/server/instagram/send";

export function Period({ days }: { days: number }) {
  const router = useRouter(),
    params = useSearchParams();
  return (
    <select
      aria-label="Período"
      className="min-h-10 rounded-xl border bg-card px-3 text-sm"
      value={days}
      onChange={(event) => {
        const next = new URLSearchParams(params.toString());
        next.set("periodo", event.target.value);
        next.delete("pagina");
        router.push(instagramWorkspaceHref + "?" + next, { scroll: false });
      }}
    >
      {[7, 30, 90].map((n) => (
        <option value={n} key={n}>
          Últimos {n} dias
        </option>
      ))}
    </select>
  );
}
export function Insight({
  permitted,
  period,
  rule,
  summary,
}: {
  permitted: boolean;
  period: number;
  rule: string;
  summary: string;
}) {
  const [data, set] = useState<
      | Awaited<ReturnType<typeof analyzeInstagramPerformance>>
      | { error: string }
    >(),
    [busy, wait] = useState(false);
  return (
    <aside className="flex min-w-0 flex-col items-start justify-center gap-3 rounded-2xl border border-brand-soft bg-gradient-to-br from-brand-tint to-card p-5 text-sm leading-relaxed">
      <h3 className="flex items-center gap-2 text-base font-bold text-brand-text">
        <Sparkles size={18} />
        Análise de desempenho
      </h3>
      <p className="[overflow-wrap:anywhere]">{summary}</p>
      {data &&
        ("error" in data ? (
          <p role="alert">{data.error}</p>
        ) : (
          <div
            aria-live="polite"
            className="grid gap-2 [overflow-wrap:anywhere]"
          >
            <strong>{data.demo ? "Simulação local" : "Análise da IA"}</strong>
            <p>{data.analysis}</p>
            <strong>Sugestão de Direct</strong>
            <p className="rounded-xl bg-card p-3">{data.message}</p>
          </div>
        ))}
      {permitted && (
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={async () => {
            wait(true);
            try {
              set(await analyzeInstagramPerformance(period, rule));
            } catch {
              set({
                error:
                  "Não foi possível gerar a análise. Verifique seu acesso.",
              });
            } finally {
              wait(false);
            }
          }}
        >
          <WandSparkles size={15} />
          {busy ? "Analisando…" : "Analisar e sugerir com IA"}
        </Button>
      )}
    </aside>
  );
}
const Photos = createContext<InstagramPostOption[]>([]);
export function RulePhoto({ id }: { id?: string }) {
  const photo = useContext(Photos).find((p) => p.id === id)?.thumbnail;
  return photo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={photo}
      alt=""
      referrerPolicy="no-referrer"
      loading="lazy"
      className="size-12 shrink-0 rounded-xl object-cover"
    />
  ) : (
    <Workflow className="size-11 shrink-0 rounded-xl bg-brand-tint p-3 text-brand-text" />
  );
}
export function RulePhotos({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  const [posts, save] = useState<InstagramPostOption[]>([]);
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    void mediaRequest<{ posts: InstagramPostOption[] }>(
      instagramAutomationEndpoint + "?tipo=publicacoes",
      c.signal,
    )
      .then((r) => {
        if (!c.signal.aborted && Array.isArray(r?.posts)) save(r.posts);
      })
      .catch(() => {});
    return () => c.abort();
  }, [enabled]);
  return <Photos.Provider value={posts}>{children}</Photos.Provider>;
}
export function Trend({
  points,
}: {
  points: { day: string; matched: number; contacted: number }[];
}) {
  const chart = useRef<SVGSVGElement>(null);
  const [width, resize] = useState(604);
  useEffect(() => {
    if (!chart.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        resize(
          Math.max(250, Math.min(700, Math.floor(entry.contentRect.width))),
        );
    });
    observer.observe(chart.current);
    return () => observer.disconnect();
  }, []);
  const span = width - 64;
  const ticks = Math.max(2, Math.floor(span / 78));
  const labels = new Set(
    Array.from({ length: ticks + 1 }, (_, i) =>
      Math.round(((points.length - 1) * i) / ticks),
    ),
  );
  const [active, set] = useState<number>();
  const peak = Math.max(1, ...points.map((p) => p.matched)),
    step = Math.ceil(peak / 4),
    max = step * 4;
  const x = (i: number) => 32 + (i * span) / (points.length - 1),
    y = (n: number) => 147 - (n * 120) / max;
  const point = active == null ? undefined : points[active];
  return (
    <section className="min-w-0 rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">Evolução das interações</h3>
        <div className="flex gap-3 text-xs">
          <span className="font-semibold text-brand-text">● Comentários</span>
          <span className="font-semibold text-blue-600 dark:text-blue-300">
            ◆ Contatos no Direct
          </span>
        </div>
      </div>
      <svg
        ref={chart}
        viewBox={"0 0 " + width + " 181"}
        className="w-full text-muted-foreground"
        role="img"
        aria-label="Comentários e pessoas contatadas por dia"
        onPointerLeave={() => set(undefined)}
      >
        {[0, 1, 2, 3, 4].map((n) => (
          <g key={n}>
            <path
              d={"M32 " + y(n * step) + "H" + (width - 32)}
              stroke="currentColor"
              opacity=".22"
              strokeDasharray="4 4"
            />
            <text
              x="29"
              y={y(n * step) + 4}
              textAnchor="end"
              fill="currentColor"
              fontSize={12}
            >
              {n * step >= 1000
                ? ((n * step) / 1000).toFixed(1) + "k"
                : n * step}
            </text>
          </g>
        ))}
        {(["matched", "contacted"] as const).map((k, j) => {
          const line = points.map((v, i) => x(i) + "," + y(v[k])).join(" ");
          return (
            <g key={k} className={j ? "text-blue-500" : "text-brand-text"}>
              <polygon
                points={"32,147 " + line + " " + (width - 32) + ",147"}
                fill="currentColor"
                opacity=".06"
              />
              <polyline
                points={line}
                stroke="currentColor"
                strokeWidth="2.5"
                strokeDasharray={j ? "6 3" : undefined}
                fill="none"
                strokeLinejoin="round"
              />
              {points.map((v, i) =>
                points.length < 10 || v[k] || active === i ? (
                  <circle
                    key={i}
                    cx={x(i)}
                    cy={y(v[k])}
                    r={active === i ? 5 : Math.min(3, span / points.length / 3)}
                    fill="currentColor"
                  />
                ) : null,
              )}
            </g>
          );
        })}
        {points.map((p, i) => (
          <g key={p.day}>
            {labels.has(i) && (
              <text
                x={x(i)}
                y="171"
                textAnchor="middle"
                fill="currentColor"
                fontSize={14}
              >
                {p.day}
              </text>
            )}
            <rect
              fill="transparent"
              x={x(i) - span / (2 * (points.length - 1))}
              width={span / (points.length - 1)}
              height="150"
              onPointerMove={() => set(i)}
            />
          </g>
        ))}
      </svg>
      <details className="text-xs text-muted-foreground">
        <summary className="cursor-pointer">
          {point
            ? point.day +
              " · " +
              point.matched +
              " comentários · " +
              point.contacted +
              " contatos"
            : "Ver dados diários · Horário de Brasília"}
        </summary>
        <div className="max-h-48 overflow-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th>Data</th>
                <th>Comentários</th>
                <th>Contatos no Direct</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.day}>
                  <td>{p.day}</td>
                  <td>{p.matched}</td>
                  <td>{p.contacted}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
