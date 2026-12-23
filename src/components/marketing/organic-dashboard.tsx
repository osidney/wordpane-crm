"use client";
import { useEffect, useState, useId, type CSSProperties } from "react";
import {
  CalendarDays,
  ChartNoAxesCombined,
  Eye,
  Heart,
  MousePointerClick,
  Users,
  Sparkles,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
  Layers,
} from "lucide-react";
import { PageControls } from "@/components/ui/page-controls";
import { Button } from "@/components/ui/button";
import { askCrm } from "@/components/ui/ask-crm";
import {
  socialAction,
  type SocialResult,
} from "@/server/marketing/social-actions";
import {
  attribution,
  socialAdvice,
} from "@/server/marketing/social-governance";
import { brasilSlot, series, segments } from "@/lib/organic-metrics";
import { combineReports, uniqueProfiles } from "@/lib/social-summary";
import s from "./organic.module.css";
type Days = 7 | 30 | 90;
type Stats = NonNullable<SocialResult["stats"]>;
type Funnel = Awaited<ReturnType<typeof attribution>>;
const labels = [
  "Impressões",
  "Visualizações",
  "Engajamento",
  "Cliques",
  "Seguidores",
];
const detail = [
  "impressões",
  "visualizações",
  "interações",
  "cliques",
  "variação de seguidores",
];
const tones = [
  "var(--accent-text)",
  "#357ae2",
  "#db5579",
  "#cf7905",
  "#09959d",
];
const fmt = (v?: number | null) =>
  v == null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const day = (v: string) =>
  new Date(v + "T12:00Z")
    .toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "short",
      timeZone: "UTC",
    })
    .replace(" de ", " ")
    .replace(".", "");
const metrics = (d?: Stats["previous"]) => [
  d?.totals.impressions,
  d?.totals.views,
  d?.totals.engagementRate,
  d?.totals.clicks,
  d?.followers.current,
];
const numeric = (v: number | null): v is number => v != null;
function Plot({ data, index }: { data: Stats; index: number }) {
  const uid = useId(),
    [cursor, focus] = useState<number>();
  const a = series(data.daily, index),
    b = series(data.previous?.daily ?? [], index),
    vals = [...a, ...b].filter(numeric);
  const low = Math.min(0, ...vals),
    high = Math.max(1, ...vals),
    max = Math.max(...a.filter(numeric)),
    peak = a.indexOf(max);
  const now = metrics(data)[index],
    before = metrics(data.previous)[index],
    unit = index === 2 ? "%" : "";
  if (peak === -1 || a.length < 2)
    return (
      <article>
        <h3>{labels[index]} no período</h3>
        {[now, before].map((v, i) => (
          <div key={i} className={s.bar}>
            <div>
              {i ? "Período anterior" : "Período atual"}
              <b>
                {fmt(v)}
                {v != null && unit}
              </b>
            </div>
            <div>
              <i
                style={{
                  width:
                    ((v ?? 0) * 100) / Math.max(1, now ?? 0, before ?? 0) + "%",
                  background: i ? "#94a3b8" : tones[index],
                }}
              />
            </div>
          </div>
        ))}
        <small>Série diária indisponível para esta métrica.</small>
      </article>
    );
  const pos = cursor ?? peak,
    x = (pos * 620) / (a.length - 1),
    color = tones[index],
    paths = segments(a, low, high, 620, 158);
  const gradient = paths.length === 1 && a.every(numeric);
  return (
    <article className={s.chart}>
      <div className={s.row}>
        <h3>Evolução · {detail[index]}</h3>
        <div className={s.legend}>
          <span style={{ borderColor: color }} />
          Atual{" "}
          {b.some(numeric) && (
            <>
              <span />
              Anterior
            </>
          )}
        </div>
      </div>
      <svg
        viewBox="0 0 704 210"
        role="img"
        aria-label={
          "Evolução diária de " +
          detail[index] +
          ". Use as setas para percorrer as datas."
        }
        tabIndex={0}
        onKeyDown={(e) => {
          if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
            e.preventDefault();
            focus(
              Math.min(
                a.length - 1,
                Math.max(0, pos + (e.key === "ArrowLeft" ? -1 : 1)),
              ),
            );
          }
        }}
        onPointerLeave={() => focus(undefined)}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          focus(
            Math.max(
              0,
              Math.min(
                a.length - 1,
                Math.round(
                  ((((e.clientX - r.left) * 704) / r.width - 61) / 620) *
                    (a.length - 1),
                ),
              ),
            ),
          );
        }}
      >
        <defs>
          <linearGradient id={uid} x2="0%" y2="100%">
            <stop stopColor={color} stopOpacity=".22" />
            <stop offset="100%" stopColor={color} stopOpacity=".01" />
          </linearGradient>
        </defs>
        <g transform="translate(61 15)">
          {Array.from({ length: 5 }, (_, i) => (
            <g key={i} transform={`translate(0 ${158 - i * 39.5})`}>
              <path d="M0 0h620" stroke="var(--border)" strokeDasharray="4 4" />
              <text textAnchor="end" x="-9" y="4">
                {Intl.NumberFormat("pt-BR", {
                  notation: "compact",
                  maximumFractionDigits: 1,
                }).format(low + ((high - low) * i) / 4)}
              </text>
            </g>
          ))}
          {gradient && <path d={paths[0] + "V158H0Z"} fill={`url(#${uid})`} />}
          {segments(b, low, high, 620, 158).map((d) => (
            <path
              key={d}
              d={d}
              fill="none"
              stroke="#97a6bb"
              strokeWidth="2"
              strokeDasharray="5 5"
            />
          ))}
          {paths.map((d) => (
            <path
              key={d}
              d={d}
              strokeWidth="2.7"
              stroke={color}
              strokeLinejoin="round"
              strokeLinecap="round"
              fill="none"
            />
          ))}
          {a[pos] != null && (
            <circle
              cx={x}
              cy={158 - ((a[pos]! - low) * 158) / (high - low)}
              r="5"
              fill={color}
              stroke="white"
              strokeWidth={2}
            />
          )}
          {Array.from({ length: 7 }, (_, i) =>
            Math.round((i * (a.length - 1)) / 6),
          ).map((j, i) => (
            <text
              key={i}
              x={(j * 620) / (a.length - 1)}
              y="187"
              textAnchor={i === 6 ? "end" : i ? "middle" : "start"}
            >
              {day(data.daily[j]!.date)}
            </text>
          ))}
        </g>
      </svg>
      <div className={s.hint}>
        <TrendingUp size={17} />
        <span>
          {cursor == null && max > 0 ? "Pico do período · " : ""}
          <b>{day(data.daily[pos]!.date)}</b> · {fmt(a[pos])} {detail[index]}{" "}
          {cursor != null && b[pos] != null && " · Anterior " + fmt(b[pos])}
        </span>
      </div>
    </article>
  );
}
function Heat({ data }: { data: Stats }) {
  const days = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
  const slots = data.times.map((t) => ({ ...t, ...brasilSlot(t) })),
    top = slots[0];
  const hours = Array.from(new Set(slots.map((t) => t.hour))).sort(
    (a, b) => a - b,
  );
  const [selected, pick] = useState(top);
  return (
    <article>
      <h3>Engajamento por dia e horário</h3>
      <small>Histórico da conta · Horário de Brasília</small>
      {top ? (
        <>
          <div className={s.heat}>
            <span />
            {days.map((d) => (
              <span key={d}>{d}</span>
            ))}
            {hours.map((h) => (
              <div key={h} style={{ display: "contents" }}>
                <span>{h}h</span>
                {days.map((d, i) => {
                  const t = slots.find((v) => v.day === i && v.hour === h);
                  return t ? (
                    <button
                      type="button"
                      key={d}
                      aria-label={
                        d +
                        " " +
                        h +
                        "h · " +
                        fmt(t.avg_engagement) +
                        " interações em média"
                      }
                      onFocus={() => pick(t)}
                      onClick={() => pick(t)}
                      onMouseEnter={() => pick(t)}
                      style={{
                        background: `color-mix(in srgb,var(--accent-text) ${12 + (88 * t.avg_engagement) / Math.max(top.avg_engagement, 1)}%,var(--bg-raised))`,
                      }}
                    />
                  ) : (
                    <i key={d} />
                  );
                })}
              </div>
            ))}
          </div>
          {selected && (
            <small>
              {days[selected.day]} · {selected.hour}h ·{" "}
              {fmt(selected.avg_engagement)} interações em média ·{" "}
              {selected.post_count} publicações
            </small>
          )}
        </>
      ) : (
        <p>Sem histórico de horários disponível.</p>
      )}
    </article>
  );
}
function Ranking({ data }: { data: Funnel }) {
  const [page, set] = useState(1),
    pages = Math.ceil(data.rows.length / 5);
  const money = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: data.currency,
  });
  return (
    <article>
      <h3>Publicações por leads {data.sample && "· Exemplo"}</h3>
      {!data.rows.length ? (
        <p>Sem publicações concluídas nesta conta.</p>
      ) : (
        <>
          <div className={s.table}>
            <span>Publicação</span>
            <span>Leads</span>
            <span>Vendas</span>
            <span>Valor</span>
          </div>
          {data.rows.slice((page - 1) * 5, page * 5).map((r) => (
            <div key={r.id} className={s.table}>
              <div>
                <Layers size={16} />
                <span>
                  {r.caption || "Sem legenda"}{" "}
                  {r.shared && <small>· Multicanal</small>}
                </span>
              </div>
              <b>{r.leads}</b>
              <span>{r.sales}</span>
              <span>{money.format(r.value)}</span>
            </div>
          ))}
          {pages > 1 && (
            <PageControls
              page={page}
              pages={pages}
              previous={
                <button disabled={page === 1} onClick={() => set(page - 1)}>
                  <ChevronLeft />
                  Anterior
                </button>
              }
              next={
                <button disabled={page === pages} onClick={() => set(page + 1)}>
                  Próxima
                  <ChevronRight />
                </button>
              }
            />
          )}
          <small>
            Até 100 publicações. Links multicanal podem reunir leads de várias
            redes.
          </small>
        </>
      )}
    </article>
  );
}
function Report({
  group,
  connection,
  account,
  days,
  demo,
}: {
  connection: string;
  group: string;
  account: string;
  days: Days;
  demo: boolean;
}) {
  const [stats, load] = useState<Stats>(),
    [data, save] = useState<Funnel>(),
    [err, error] = useState(""),
    [fail, failed] = useState(false),
    [index, choose] = useState(0),
    [busy, wait] = useState(false),
    [info, say] = useState("");
  useEffect(() => {
    let live = true;
    const profiles: NonNullable<SocialResult["accounts"]> = JSON.parse(group);
    const unique = uniqueProfiles(profiles);
    async function read() {
      const rows: Stats[] = [];
      for (const a of unique) {
        if (!live) return;
        try {
          const result = await socialAction({
            action: "stats",
            key: connection,
            account: a.id,
            days,
          });
          if (result.stats) rows.push(result.stats);
          else if (profiles.length === 1)
            error(result.error || "Métricas indisponíveis.");
        } catch {
          if (live) error("Não foi possível carregar todas as métricas.");
        }
      }
      if (!live) return;
      load(profiles.length > 1 ? combineReports(rows) : rows[0]);
      if (profiles.length > 1 && rows.length < unique.length)
        error(
          `Dados parciais · ${rows.length} de ${unique.length} perfis com métricas disponíveis.`,
        );
    }
    void read();
    attribution(
      connection,
      profiles.map((a) => a.id),
      days,
    )
      .then((v) => {
        if (live) save(v);
      })
      .catch(() => {
        if (live) failed(true);
      });
    return () => {
      live = false;
    };
  }, [connection, group, days]);
  const sums = data?.rows.reduce(
    (a, r) => ({
      leads: a.leads + r.leads,
      open: a.open + r.open,
      sales: a.sales + r.sales,
      value: a.value + r.value,
    }),
    { leads: 0, open: 0, sales: 0, value: 0 },
  );
  const bars = [stats?.totals.clicks, sums?.leads, sums?.open, sums?.sales],
    max = Math.max(1, ...bars.map((v) => v ?? 0));
  return (
    <>
      {err && <p role="alert">{err}</p>}
      {stats ? (
        <div className={s.kpis}>
          {[Eye, ChartNoAxesCombined, Heart, MousePointerClick, Users].map(
            (Icon, i) => {
              const v = metrics(stats)[i],
                w = metrics(stats.previous)[i],
                a = series(stats.daily, i),
                values = a.filter(numeric),
                delta =
                  v != null && w != null && w > 0 ? (v / w - 1) * 100 : null;
              return (
                <button
                  type="button"
                  key={i}
                  style={{ "--tone": tones[i] } as CSSProperties}
                  onClick={() => choose(i)}
                  aria-pressed={index === i}
                >
                  <div>
                    <i>
                      <Icon size={18} />
                    </i>
                    {labels[i]}
                  </div>
                  <div>
                    <strong>
                      {fmt(v)}
                      {i === 2 && v != null && "%"}
                    </strong>
                    {values.length > 1 && (
                      <svg viewBox="-2 -2 96 37" aria-hidden>
                        {segments(
                          a,
                          Math.min(...values),
                          Math.max(...values),
                          92,
                          32,
                        ).map((d) => (
                          <path
                            key={d}
                            d={d}
                            fill="none"
                            stroke="var(--tone)"
                            strokeWidth="1.7"
                            strokeLinejoin="round"
                          />
                        ))}
                      </svg>
                    )}
                  </div>
                  <small>
                    {delta != null ? (
                      <>
                        <b
                          style={{
                            color: delta < 0 ? "#de5858" : "var(--accent-text)",
                          }}
                        >
                          {delta > 0 ? "↗ " : delta < 0 ? "↘ " : ""}
                          {fmt(Math.abs(delta))}%
                        </b>{" "}
                        vs. anterior
                      </>
                    ) : (
                      "Sem comparação"
                    )}
                    {i === 4 &&
                      stats.followers.gained != null &&
                      " · Saldo " + fmt(stats.followers.gained)}
                  </small>
                </button>
              );
            },
          )}
        </div>
      ) : (
        !err && <p role="status">Consultando desempenho…</p>
      )}
      <div className={s.panels}>
        {stats ? (
          <Plot key={index} data={stats} index={index} />
        ) : (
          <article>
            <h3>Evolução do perfil</h3>
            <p>{err ? "Sem série disponível." : "Carregando…"}</p>
          </article>
        )}
        <article>
          <h3>Resultados no funil</h3>
          <small>Leads do período por links rastreáveis · Situação atual</small>
          {fail ? (
            <p role="alert">Funil indisponível.</p>
          ) : sums && data ? (
            <>
              {bars.map((v, i) => (
                <div key={i} className={s.bar}>
                  <div>
                    {
                      [
                        "Cliques informados pela rede",
                        "Leads identificados",
                        "Oportunidades abertas",
                        "Vendas ganhas",
                      ][i]
                    }
                    <b>{fmt(v)}</b>
                  </div>
                  <div>
                    <i style={{ width: ((v ?? 0) * 100) / max + "%" }} />
                  </div>
                </div>
              ))}
              <div className={s.money}>
                Receita atribuída ao orgânico
                <strong>
                  {new Intl.NumberFormat("pt-BR", {
                    style: "currency",
                    currency: data.currency,
                  }).format(sums.value)}
                </strong>
              </div>
            </>
          ) : (
            <p>Carregando…</p>
          )}
        </article>
        {data && <Ranking data={data} />}
        {stats && account && <Heat data={stats} />}
      </div>
      {account ? (
        <article>
          <div className={s.row}>
            <div>
              <h3>Estratégia com Olivia e Lucas</h3>
              <small>
                Ideias de conteúdo, formatos e horários com base nos resultados.
              </small>
            </div>
            <Button
              disabled={busy || !stats || !data}
              onClick={async () => {
                if (
                  !demo &&
                  !(await askCrm({
                    title: "Analisar desempenho?",
                    message:
                      "Enviar métricas, horários, resultados comerciais e trechos das legendas de até 10 publicações ao modelo de IA configurado? Pode haver custo.",
                    confirmLabel: "Enviar à IA",
                    tone: "success",
                  }))
                )
                  return;
                wait(true);
                try {
                  say(await socialAdvice(connection, account, days, true));
                } catch {
                  say("Não foi possível concluir a análise. Tente novamente.");
                } finally {
                  wait(false);
                }
              }}
            >
              <Sparkles size={16} />
              {busy ? "Analisando…" : "Analisar com IA"}
            </Button>
          </div>
          {info && (
            <p className="whitespace-pre-wrap" role="status">
              {info}
            </p>
          )}
        </article>
      ) : (
        <article>
          <h3>Estratégia com Olivia e Lucas</h3>
          <p>
            Selecione um perfil para analisar horários e receber recomendações
            específicas da IA.
          </p>
        </article>
      )}
    </>
  );
}
export function OrganicDashboard({
  connection,
  accounts,
  initialDays,
  demo,
}: {
  connection: string;
  accounts: NonNullable<SocialResult["accounts"]>;
  initialDays: Days;
  demo: boolean;
}) {
  const [days, period] = useState(initialDays),
    [retry, refresh] = useState(0);
  const account = accounts[0];
  return (
    <div className={s.root}>
      <div className={s.row}>
        <small>
          {demo ? "Dados de demonstração · " : ""}Comparação com os {days} dias
          anteriores · Datas em UTC
        </small>
        <div className={s.filters}>
          <CalendarDays size={16} />
          <select
            aria-label="Período de análise"
            value={days}
            onChange={(e) => period(Number(e.target.value) as Days)}
          >
            {[7, 30, 90].map((n) => (
              <option key={n} value={n}>
                Últimos {n} dias
              </option>
            ))}
          </select>
          <Button variant="outline" onClick={() => refresh(retry + 1)}>
            Atualizar
          </Button>
        </div>
      </div>
      {accounts.length > 1 && (
        <small>
          Consolidado por rede e perfil · Engajamento ponderado por impressões.
          Publicações multicanal contam uma vez no funil.
        </small>
      )}
      {account?.profile &&
        accounts.filter(
          (x) =>
            x.profile === account.profile && x.platform === account.platform,
        ).length > 1 && (
          <small>
            As métricas do perfil agrupam contas da mesma rede neste perfil
            Zernio. Os horários e o funil usam a conta selecionada.
          </small>
        )}
      {account ? (
        <Report
          key={account.id + ":" + days + ":" + retry}
          group={JSON.stringify(accounts)}
          account={accounts.length === 1 ? account.id : ""}
          days={days}
          connection={connection}
          demo={demo}
        />
      ) : (
        <p>Selecione uma conexão com perfis sociais disponíveis.</p>
      )}
    </div>
  );
}
