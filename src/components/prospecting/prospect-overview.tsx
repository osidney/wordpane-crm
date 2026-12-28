"use client";
import {
  ArrowRight,
  Building2,
  CheckCheck,
  ChevronRight,
  CircleAlert,
  FolderOpen,
  History,
  Layers3,
  Radar,
  Search,
  Target,
  Workflow,
  Wallet,
  RadioTower,
  ChartNoAxesCombined,
  CalendarClock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  type Apify,
  useData,
  Notice,
  sources,
  when,
  usd,
  searchStatuses,
} from "./common";
import s from "./prospect-hub.module.css";
type Overview = {
  inventory: {
    total: number;
    qualified: number;
    contacts: number;
    fresh: number;
    late: number;
  };
  deals?: { total: number; companies: number };
  origins: { source: keyof typeof sources; n: number }[];
  summary: { pending: number; requests: number; rules: number };
  attention: { name: string; id: string; note: string }[];
  signals: {
    name: string;
    kind: string;
    reason: string;
    score: number;
    service: string;
  }[];
};
type Area =
  | "companies"
  | "lists"
  | "search"
  | "report"
  | "radar"
  | "outreach"
  | "cadences";
export function ProspectOverview({
  data,
  version,
  go,
  openSearch,
  open,
  filter,
}: {
  data: Apify;
  version: number;
  go: (k: Area) => void;
  openSearch: (id: string, label: string) => void;
  open: (id: string) => void;
  filter: (status: string, source?: string) => void;
}) {
  const { data: d, error } = useData<Overview>(
    "/api/prospecting/overview",
    version,
  );
  if (!d)
    return error ? (
      <Notice message={error} error />
    ) : (
      <p className={s.hint}>Carregando indicadores…</p>
    );
  const { inventory, summary, origins } = d;
  const total = inventory.total;
  const spend =
    data.monthlyBudgetUsd > 0
      ? Math.round((100 * data.reservedUsd) / data.monthlyBudgetUsd)
      : 0;
  const next = summary.pending
    ? {
        title:
          summary.pending === 1
            ? "1 oportunidade para revisar"
            : summary.pending + " oportunidades para revisar",
        copy: summary.requests
          ? summary.requests +
            (summary.requests === 1
              ? " possível pedido de serviço."
              : " possíveis pedidos de serviço.") +
            " Confira as evidências antes de abordar."
          : "Veja os sinais encontrados nas empresas e escolha as próximas abordagens.",
        action: "Revisar no radar",
        target: "radar",
      }
    : inventory.fresh
      ? {
          title:
            inventory.fresh === 1
              ? "1 empresa para conhecer"
              : inventory.fresh + " empresas para conhecer",
          copy: "Confira os perfis, organize suas listas e qualifique os melhores contatos.",
          action: "Analisar empresas",
          target: "companies",
        }
      : {
          title: "Qual mercado você quer explorar?",
          copy: "Escolha as fontes, defina uma região e salve os resultados em uma lista.",
          action: "Abrir extrator",
          target: "search",
        };
  const metrics = [
    {
      title: "Empresas salvas",
      icon: Building2,
      count: total,
      caption: inventory.fresh + " novas para avaliar",
      onClick: () => filter(""),
    },
    {
      title: "Qualificadas",
      icon: CheckCheck,
      count: inventory.qualified,
      caption: total
        ? Math.round((inventory.qualified * 100) / total) + "% da base"
        : "Aguardando análise",
      onClick: () => filter("qualified"),
    },
    {
      title: "No radar",
      icon: Radar,
      count: summary.pending,
      caption:
        summary.rules +
        (summary.rules === 1 ? " regra ativa" : " regras ativas"),
      onClick: () => go("radar"),
    },
    d.deals
      ? {
          title: "Negociações",
          icon: Layers3,
          count: d.deals.total,
          caption:
            d.deals.companies +
            (d.deals.companies === 1
              ? " empresa no funil"
              : " empresas no funil"),
          onClick: () => go("report"),
        }
      : {
          title: "Retornos em atraso",
          icon: CalendarClock,
          count: inventory.late,
          caption: "Revisar empresas",
          onClick: () => filter(""),
        },
  ];
  return (
    <section className={s.hub}>
      <div className={s.hero}>
        <div>
          <span className={s.kicker}>
            <RadioTower size={15} />
            Prospecção comercial
          </span>
          <h2>{next.title}</h2>
          <p>{next.copy}</p>
          <button
            type="button"
            onClick={() =>
              next.target === "companies"
                ? filter("new")
                : go(next.target as Area)
            }
          >
            {next.action}
            <ArrowRight size={15} />
          </button>
        </div>
        <div className={s.orbit} aria-hidden>
          <i />
          <b />
          <span />
          <Radar />
        </div>
      </div>
      <div className={s.metrics}>
        {metrics.map((m) => (
          <button key={m.title} type="button" onClick={m.onClick}>
            <span>
              <m.icon size={17} />
              {m.title}
            </span>
            <strong>{m.count.toLocaleString("pt-BR")}</strong>
            <small>{m.caption}</small>
            <ChevronRight size={16} />
          </button>
        ))}
      </div>
      {!!d.attention.length && (
        <div className={s.panel}>
          <h3>
            <CircleAlert size={17} />
            Automações que precisam de revisão
          </h3>
          {d.attention.map((x, i) => (
            <button key={i} className={s.line} onClick={() => open(x.id)}>
              <span>
                <strong>{x.name}</strong>
                <small>{x.note}</small>
              </span>
              <ChevronRight size={15} />
            </button>
          ))}
        </div>
      )}
      <div className={s.columns}>
        <div className={s.stack}>
          <div className={s.panel}>
            <div className={s.head}>
              <h3>
                <History size={18} />
                Últimas extrações
              </h3>
              <Button variant="ghost" size="sm" onClick={() => go("search")}>
                Histórico <ArrowRight size={14} />
              </Button>
            </div>
            {data.searches
              .slice()
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .slice(0, 5)
              .map((r) => (
                <button
                  type="button"
                  className={s.line}
                  key={r.id}
                  onClick={() => openSearch(r.id, r.query)}
                >
                  <span className={s.tile}>
                    <Search size={17} />
                  </span>
                  <span className={s.grow}>
                    <strong>
                      {r.query}
                      {r.location && " · " + r.location}
                    </strong>
                    <small>
                      {r.sources.map((x) => sources[x]).join(", ")} ·{" "}
                      {when(r.createdAt)}
                    </small>
                  </span>
                  <span className={s.badge} data-status={r.status}>
                    {searchStatuses[r.status]}
                  </span>
                  <span className={s.right}>
                    <strong>{r.found}</strong>
                    <small>{r.found === 1 ? "empresa" : "empresas"}</small>
                  </span>
                  <ChevronRight size={15} />
                </button>
              ))}
            {!data.searches.length && (
              <div className={s.steps}>
                {[
                  {
                    icon: Search,
                    title: "Encontre empresas",
                    text:
                      "Pesquise em " +
                      Object.keys(sources).length +
                      " fontes e defina o limite de resultados.",
                    key: "search",
                  },
                  {
                    icon: FolderOpen,
                    title: "Organize os resultados",
                    text: "Monte listas por serviço e use as etiquetas do CRM.",
                    key: "lists",
                  },
                  {
                    icon: Target,
                    title: "Escolha as oportunidades",
                    text: "Revise os sinais antes de criar uma negociação.",
                    key: "radar",
                  },
                ].map((item) => (
                  <button
                    key={item.key}
                    className={s.line}
                    onClick={() => go(item.key as Area)}
                  >
                    <span className={s.tile}>
                      <item.icon size={18} />
                    </span>
                    <span className={s.grow}>
                      <strong>{item.title}</strong>
                      <small>{item.text}</small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className={s.panel}>
            <div className={s.head}>
              <h3>
                <Radar size={18} />
                Sinais do radar
              </h3>
              <Button variant="ghost" size="sm" onClick={() => go("radar")}>
                Ver radar <ArrowRight size={14} />
              </Button>
            </div>
            {d.signals.map((x, i) => (
              <button
                type="button"
                className={s.line}
                key={i}
                onClick={() => go("radar")}
              >
                <span className={s.grow}>
                  <strong>
                    {x.name} · {x.service}
                  </strong>
                  <small>{x.reason}</small>
                </span>
                <span className={s.badge}>
                  {x.kind === "request" ? "Possível pedido" : "Oportunidade"}
                </span>
                <ChevronRight size={15} />
              </button>
            ))}
            {!d.signals.length && (
              <p className={s.hint}>
                {summary.rules
                  ? "Nenhum sinal aguarda revisão."
                  : "Configure regras para identificar pedidos, anúncios, vagas e empresas sem site identificado."}
              </p>
            )}
          </div>
        </div>
        <div className={s.stack}>
          <div className={s.panel}>
            <div className={s.head}>
              <h3>
                <ChartNoAxesCombined size={18} />
                Empresas por fonte
              </h3>
              <Button size="sm" variant="ghost" onClick={() => go("report")}>
                Resultados <ArrowRight size={14} />
              </Button>
            </div>
            {origins.length ? (
              <div className={s.bars}>
                {origins.map((x) => (
                  <button
                    key={x.source}
                    type="button"
                    onClick={() => filter("", x.source)}
                  >
                    <span>
                      {sources[x.source] || x.source}
                      <b>{x.n}</b>
                    </span>
                    <progress value={x.n} max={origins[0]!.n} />
                  </button>
                ))}
                <small>
                  A mesma empresa pode aparecer em mais de uma fonte.
                </small>
              </div>
            ) : (
              <p className={s.hint}>
                Depois da primeira extração, compare as fontes que trazem mais
                empresas para sua base.
              </p>
            )}
          </div>
          <div className={s.panel}>
            <div className={s.head}>
              <h3>
                <Wallet size={17} />
                Consumo da Apify
              </h3>
              <span
                className={s.badge}
                data-status={spend >= 80 ? "partial" : ""}
              >
                {data.configured ? spend + "%" : "Sem conexão"}
              </span>
            </div>
            {data.configured ? (
              <div className={s.bars}>
                <span>
                  <strong>{usd(data.reservedUsd)}</strong> de{" "}
                  {usd(data.monthlyBudgetUsd)}
                </span>
                <progress value={Math.min(spend, 100)} max={100} />
                <small>
                  Gastos e reservas do mês em dólar, incluindo enriquecimentos e
                  pesquisas.
                </small>
                {spend >= 80 && (
                  <p>Confira o limite antes de iniciar novas extrações.</p>
                )}
              </div>
            ) : (
              <p className={s.hint}>
                Conecte sua conta em Configurar para definir o orçamento mensal
                e o teto de cada fonte.
              </p>
            )}
          </div>
          <button className={s.linkCard} onClick={() => go("lists")}>
            <Workflow size={20} />
            <span className={s.grow}>
              <strong>Listas de prospecção</strong>
              <small>Organize a próxima ação comercial</small>
            </span>
            <ArrowRight size={17} />
          </button>
        </div>
      </div>
    </section>
  );
}
