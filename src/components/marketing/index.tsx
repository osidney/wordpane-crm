"use client";
import { useRef, useState, useTransition, type ReactNode } from "react";
import { isProvider, providerNames, providers } from "@/lib/marketing";
import {
  PaidTraffic,
  Funnel,
  Targets,
  Advisor,
  ReportPreview,
} from "./paid-dashboard";
import type { PaidSetup } from "@/lib/paid-dashboard";
import { MousePointerClick, Workflow, Files } from "lucide-react";
import { SiteInsights } from "./site-insights";
import { Globe, Search, Images, HandCoins } from "lucide-react";
import { MediaLibrary, Attribution } from "./media-library";
import { advisors } from "@/lib/marketing-team";
import { ConversionAudit } from "./conversion-audit";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  Sparkles,
  TrendingUp,
  Megaphone,
  Cable,
  UsersRound,
  LayoutDashboard,
  ListChecks,
  ShieldCheck,
  ClipboardList,
  Wallet,
  CircleAlert,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { PageHeader } from "@/components/ui/page-header";
import { GroupedNavigation } from "@/components/ui/grouped-navigation";
import type {
  MarketingReport,
  Campaign,
  Provider,
  MarketingLead,
} from "@/lib/marketing";
import { askMarketing, createMarketingTask } from "@/server/marketing/actions";
import { Accounts, type Account } from "./accounts";
import {
  Kpis,
  Chart,
  Channels,
  Head,
  currency,
  Bar,
  orange,
  date,
} from "./charts";
import { Agent, Campaigns, Quality, Detail } from "./reports";
import { ChartSpline, Waypoints, Route, Link2 } from "lucide-react";
import dynamic from "next/dynamic";
const ConversionCenter = dynamic(() =>
  import("./conversion-center").then((m) => m.ConversionCenter),
);
import s from "./marketing.module.css";

const PaidIntake = dynamic(() =>
  import("./paid-intake").then((m) => m.PaidIntake),
);
const PaidRules = dynamic(() =>
  import("./paid-rules").then((m) => m.PaidRules),
);
const PaidSpecialist = dynamic(() =>
  import("./paid-specialist").then((m) => m.PaidSpecialist),
);
const Profit = dynamic(() => import("./paid-insights").then((m) => m.Profit));
const Journeys = dynamic(() =>
  import("./paid-insights").then((m) => m.Journeys),
);
const Diagnostics = dynamic(() =>
  import("./paid-insights").then((m) => m.Diagnostics),
);
const Tracking = dynamic(() =>
  import("./paid-insights").then((m) => m.Tracking),
);
const groups = [
  {
    label: "Visão geral",
    icon: LayoutDashboard,
    items: [{ value: "overview", label: "Visão geral", icon: LayoutDashboard }],
  },
  {
    label: "Anúncios",
    icon: Megaphone,
    items: [
      { value: "traffic", label: "Tráfego pago", icon: MousePointerClick },
      { value: "campaigns", label: "Campanhas", icon: Megaphone },
      { value: "conjuntos", label: "Conjuntos de anúncios", icon: Workflow },
      { value: "publicos", label: "Públicos", icon: UsersRound },
      { value: "rentabilidade", label: "Rentabilidade", icon: HandCoins },
      { value: "creatives", label: "Criativos", icon: Images },
    ],
  },
  {
    label: "Site e SEO",
    icon: Globe,
    items: [
      { value: "web", label: "Tráfego do site", icon: Globe },
      { value: "seo", label: "SEO", icon: Search },
    ],
  },
  {
    label: "Conversões",
    icon: TrendingUp,
    items: [
      { value: "jornada", label: "Jornada dos clientes", icon: Route },
      { value: "funnel", label: "Funil e vendas", icon: Workflow },
      { value: "reports", label: "Relatórios", icon: Files },
      { value: "return", label: "Retorno", icon: HandCoins },
      { value: "quality", label: "Qualidade dos leads", icon: UsersRound },
      { value: "conversions", label: "Eventos de conversão", icon: Waypoints },
      { value: "diagnostico", label: "Diagnóstico", icon: ShieldCheck },
      { value: "rastreamento", label: "Rastreamento", icon: Link2 },
      { value: "captacao", label: "Captação de leads", icon: ClipboardList },
      { value: "regras", label: "Automações", icon: Workflow },
    ],
  },
  {
    label: "Análises com IA",
    icon: Sparkles,
    items: [
      { value: "ai", label: "Análises com IA", icon: Sparkles },
      {
        value: "especialista",
        label: "Especialista em tráfego",
        icon: ChartSpline,
      },
    ],
  },
] as const;
type Tab =
  "accounts" | "organic" | (typeof groups)[number]["items"][number]["value"];
type Props = {
  setup?: PaidSetup;
  brandName?: string;
  data: MarketingReport;
  accounts: Account[];
  owner: boolean;
  allowWrites?: boolean;
  reports: ReactNode;
  days: number;
  provider?: Provider;
  account?: string;
  adsError?: string;
  section?: string;
};
function initial(p: Props): Tab {
  if (
    p.section === "accounts" ||
    p.adsError ||
    (p.provider && !p.account && !p.section)
  )
    return "accounts";
  for (const group of groups) {
    const match = group.items.find((item) => item.value === p.section);
    if (match) return match.value;
  }
  return "overview";
}
export function Marketing(props: Props) {
  return (
    <Workspace
      {...props}
      key={JSON.stringify([
        props.days,
        props.data.currency,
        props.provider,
        props.account,
        props.adsError,
        props.section,
      ])}
    />
  );
}
function Workspace(props: Props) {
  const { data, accounts, owner, days, provider, account, reports, adsError } =
    props;
  const [tab, setTab] = useState<Tab>(initial(props)),
    [detail, open] = useState<Campaign | null>(null),
    [question, ask] = useState<string | null>(null),
    [analysis, answer] = useState<{
      summary: string;
      leads: MarketingLead[];
    } | null>(null),
    [task, prepare] = useState<string | null>(null),
    [completed, done] = useState<string[]>([]),
    [error, warn] = useState(""),
    [busy, run] = useState(false);
  const router = useRouter(),
    [pending, start] = useTransition(),
    page = useRef<HTMLDivElement>(null);
  const money = currency(data.currency),
    currencies = Array.from(
      new Set([data.currency, ...accounts.map((a) => a.currency)]),
    );
  const selection = accounts.find(
    (a) => a.id === account && a.provider === provider,
  );
  function go(t: Tab, c: Campaign | null = null) {
    if (t === "organic") {
      router.push("/redes-sociais?section=desempenho&days=" + days);
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set("section", t);
    url.searchParams.delete("adsError");
    window.history.replaceState(null, "", url);
    open(c);
    setTab(t);
    page.current?.scrollTo({ top: 0 });
  }
  function filter(
    d: number,
    code: string,
    a?: Account,
    t = tab,
    channel?: Provider,
  ) {
    const q = new URLSearchParams({
      days: String(d),
      currency: code,
      section: t,
    });
    if (a) {
      q.set("provider", a.provider);
      q.set("account", a.id);
    }
    if (!a && channel) q.set("provider", channel);
    start(() =>
      router.replace("/marketing?" + q.toString(), { scroll: false }),
    );
  }
  function prompt(
    q = "Quais campanhas merecem atenção e o que fazer primeiro?",
  ) {
    warn("");
    choose(advisors[0]!);
    ask(q);
  }
  async function submit() {
    if (busy) return;
    warn("");
    run(true);
    try {
      if (question !== null) {
        const r = await askMarketing(
          days,
          data.currency,
          question.trim(),
          advisor.network ?? provider,
          account,
        );
        if (!r.summary) {
          warn(r.error || "A análise não foi concluída.");
          return;
        }
        answer({
          summary: advisor.name + " · " + r.summary,
          leads:
            advisor.network && !provider
              ? data.leads.map((l) => r.leads?.find((x) => x.id === l.id) ?? l)
              : (r.leads ?? data.leads),
        });
        ask(null);
        go("ai");
      } else if (task) {
        const result = await createMarketingTask(
          task.slice(0, 250),
          "Marketing · " +
            date(data.start) +
            " a " +
            date(data.end) +
            "\n" +
            task,
        );
        if (!result.ok) {
          warn(result.error || "Não foi possível confirmar a criação.");
          return;
        }
        done([...completed, task]);
        prepare(null);
      }
    } catch {
      warn(
        task
          ? "Confira as tarefas antes de repetir."
          : "Não foi possível completar a consulta. Confira sua conexão.",
      );
    } finally {
      run(false);
    }
  }
  const [advisor, choose] = useState(advisors[0]!);
  const siteTab = tab === "web" || tab === "seo";
  const paid = {
    data,
    scope: {
      days: days as 7 | 30 | 90,
      account,
      provider,
      currency: data.currency,
    },
    setup: props.setup ?? { segments: [] },
  };
  const globalTab = ["captacao", "diagnostico", "regras"].includes(tab);
  const costs = data.campaigns
    .filter((c) => c.sales > 0)
    .sort((a, b) => a.spend / a.sales - b.spend / b.sales)
    .slice(0, 5);
  const topCost = Math.max(1, ...costs.map((c) => c.spend / c.sales));
  const highlights = [...new Set([...data.alerts, ...data.recommendations])];
  const selectionFailed = accounts.some(
    (a) => a.error && a.currency === data.currency &&
      (!provider || a.provider === provider) && (!account || a.id === account),
  );
  const emptyState =
    (tab === "overview" || tab === "reports") &&
    accounts.length > 0 &&
    data.campaigns.length === 0 ? (
      <div className={s.note}>
        <h3>Sem dados de anúncios para esta seleção</h3>
        <p>
          {selectionFailed
            ? "Há falhas na sincronização. Confira as contas conectadas."
            : "Altere o período ou confira as contas de anúncios em " + data.currency + "."}
        </p>
        <div>
          <Button size="sm" variant="outline" onClick={() => go("accounts")}>
            <Cable size={16} /> Ver contas
          </Button>
        </div>
      </div>
    ) : null;
  return (
    <div className={s.page} ref={page}>
      <div className={s.content} aria-busy={pending}>
        <PageHeader
          icon={TrendingUp}
          title="Inteligência de Marketing"
          description="Do investimento em anúncios à receita recebida."
          actions={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => go("accounts")}
                aria-pressed={tab === "accounts"}
              >
                <Cable size={15} />
                Contas conectadas
              </Button>
              {tab !== "accounts" && !globalTab && (
                <>
                  <label className={s.person}>
                    <CalendarDays size={16} />
                    <select
                      disabled={pending}
                      aria-label="Período"
                      value={days}
                      onChange={(e) =>
                        filter(
                          Number(e.target.value),
                          data.currency,
                          selection,
                          tab,
                          provider,
                        )
                      }
                    >
                      {[7, 30, 90].map((d) => (
                        <option key={d} value={d}>
                          Últimos {d} dias
                        </option>
                      ))}
                    </select>
                  </label>
                  {!siteTab && (
                    <>
                      {tab !== "reports" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => go("reports")}
                        >
                          <Files size={15} />
                          Relatórios
                        </Button>
                      )}
                      <Button
                        size="sm"
                        disabled={pending || !owner}
                        onClick={() => prompt()}
                      >
                        <Sparkles size={15} />
                        Perguntar à IA
                      </Button>
                    </>
                  )}
                </>
              )}
            </>
          }
        />
        <GroupedNavigation
          label="Seções de Marketing"
          groups={groups}
          value={tab}
          onChange={go}
        />
        {pending && <p role="status">Atualizando período e contas…</p>}
        {tab === "overview" && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => go("organic")}>
              <ChartSpline size={15} />
              Desempenho das redes
            </Button>
          </div>
        )}
        {tab === "conversions" && (
          <ConversionCenter
            days={days}
            currency={data.currency}
            provider={provider}
            account={account}
          />
        )}
        {siteTab && (
          <SiteInsights
            key={tab}
            source={tab === "web" ? "googleanalytics" : "googlesearchconsole"}
            days={days as 7 | 30 | 90}
          />
        )}
        {!siteTab && tab !== "accounts" && !globalTab && (
          <>
            {(accounts.length > 1 || selection || provider) && (
              <div className={s.between}>
                <div className={s.row}>
                  {currencies.length > 1 && (
                    <select
                      disabled={pending}
                      aria-label="Moeda"
                      value={data.currency}
                      onChange={(e) => filter(days, e.target.value)}
                    >
                      {currencies.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  )}
                  <select
                    disabled={pending}
                    aria-label="Conta de anúncios"
                    value={
                      selection
                        ? selection.provider + ":" + selection.id
                        : (provider ?? "")
                    }
                    onChange={(e) =>
                      filter(
                        days,
                        data.currency,
                        accounts.find(
                          (a) => a.provider + ":" + a.id === e.target.value,
                        ),
                        tab,
                        isProvider(e.target.value) ? e.target.value : undefined,
                      )
                    }
                  >
                    <option value="">Todas as contas · {data.currency}</option>
                    {providers
                      .filter((p) =>
                        accounts.some(
                          (a) =>
                            a.provider === p && a.currency === data.currency,
                        ),
                      )
                      .map((p) => (
                        <option key={p} value={p}>
                          {providerNames[p]} · Todas
                        </option>
                      ))}
                    {accounts
                      .filter((a) => a.currency === data.currency)
                      .map((a) => (
                        <option
                          key={a.provider + ":" + a.id}
                          value={a.provider + ":" + a.id}
                        >
                          {providerNames[a.provider]} · {a.name} · {a.id}
                        </option>
                      ))}
                  </select>
                </div>
                <small>
                  {date(data.start)} – {date(data.end)}
                </small>
              </div>
            )}
            {!accounts.length ? (
              <div className={s.note}>
                <h3>Comece conectando sua conta de anúncios</h3>
                <p>
                  Importe investimentos e compare os resultados com as vendas
                  registradas no CRM.
                </p>
                <div>
                  <Button onClick={() => go("accounts")}>
                    <Cable size={16} /> Ver conexões
                  </Button>{" "}
                  <Button variant="outline" onClick={() => go("diagnostico")}>
                    <ShieldCheck size={16} />
                    Diagnóstico
                  </Button>
                </div>
              </div>
            ) : (
              !emptyState && accounts.some((a) => a.error) && (
                <div className={s.between}>
                  <p className={s.row}>
                    <CircleAlert size={16} />
                    Há falhas na sincronização. Os indicadores podem estar
                    desatualizados.
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => go("accounts")}
                  >
                    Revisar contas
                  </Button>
                </div>
              )
            )}
          </>
        )}
        {tab === "regras" && <PaidRules />}
        {tab === "captacao" && <PaidIntake />}
        {tab === "especialista" && (
          <PaidSpecialist
            data={data}
            accounts={accounts}
            days={days}
            provider={provider}
            account={account}
          />
        )}
        {tab === "jornada" && <Journeys scope={paid.scope} />}
        {tab === "diagnostico" && <Diagnostics />}
        {tab === "rastreamento" && <Tracking data={data} />}
        {(tab === "rentabilidade" ||
          tab === "conjuntos" ||
          tab === "publicos") && (
          <Profit
            key={tab}
            data={data}
            view={
              tab === "conjuntos"
                ? "group"
                : tab === "publicos"
                  ? "audience"
                  : "channel"
            }
          />
        )}
        {tab === "reports" && (
          <ReportPreview
            brand={props.brandName || "Marketing"}
            data={data}
            reports={reports}
            emptyState={emptyState}
            ask={() =>
              prompt(
                "Resuma a evolução de mídia paga, retorno e pontos de atenção para o cliente.",
              )
            }
          />
        )}
        {tab === "traffic" && <PaidTraffic {...paid} />}
        {tab === "funnel" && <Funnel data={data} />}
        {(tab === "traffic" || tab === "funnel") && (
          <>
            <Agent
              title="Análise de mídia paga"
              text={
                highlights[0] || "Compare a qualificação e o custo por venda."
              }
              action="Ver análise"
              onClick={() => go("ai")}
            />
            <Campaigns
              data={data}
              open={(c) => go("campaigns", c)}
              all={() => go("campaigns")}
            />
          </>
        )}
        {tab === "creatives" && (
          <MediaLibrary data={data} open={(c) => go("campaigns", c)} />
        )}
        {tab === "return" && (
          <>
            <Attribution data={data} open={(c) => go("campaigns", c)} />
            {owner && <ConversionAudit data={data} />}
          </>
        )}
        {tab === "overview" && (
          <>
            {emptyState ?? (
              <>
                {accounts.length > 0 && (
                  <>
                    <Kpis data={data} />
                    <div className={s.two}>
                      <Chart data={data} />
                      <Channels data={data} />
                    </div>
                  </>
                )}
                <Agent
                  title="Visão da equipe de marketing"
                  text={
                    analysis?.summary.slice(0, 210) ||
                    highlights[0] ||
                    "Confira as contas para iniciar a análise."
                  }
                  action="Ver análise"
                  onClick={() => go("ai")}
                />
                <Campaigns
                  data={data}
                  open={(c) => go("campaigns", c)}
                  all={() => go("campaigns")}
                />
              </>
            )}
            <Targets {...paid} />
            {!emptyState && (
              <small>
                Variação em relação ao período anterior. ROAS é a receita
                atribuída por unidade investida. As vendas consideram o estado
                atual dos leads criados no período.
              </small>
            )}
          </>
        )}
        {tab === "campaigns" &&
          (detail ? (
            <Detail
              c={detail}
              zernio={
                props.allowWrites &&
                owner &&
                accounts.some(
                  (a) =>
                    a.source === "zernio" &&
                    a.id === detail.accountId &&
                    a.provider === detail.provider,
                )
              }
              data={data}
              back={() => go("campaigns")}
              ask={() =>
                prompt(
                  (
                    "Analise a campanha " +
                    detail.name +
                    " (ID " +
                    detail.id +
                    ") e sugira melhorias com base nos dados disponíveis."
                  ).slice(0, 800),
                )
              }
              quality={() => go("quality")}
            />
          ) : (
            <>
              <Campaigns data={data} open={(c) => go("campaigns", c)} />
              <div className={s.two}>
                <Chart data={data} />
                <section className={s.card}>
                  <Head icon={Wallet} title="Custo de mídia por venda" />
                  <small>
                    Até cinco campanhas com menor custo na seleção de contas.
                  </small>
                  {costs.map((c, i) => (
                    <Bar
                      key={i}
                      name={c.name}
                      value={c.spend / c.sales / topCost}
                      right={money(c.spend / c.sales, true)}
                      color={orange}
                    />
                  ))}
                  {!costs.length && <p>Sem vendas atribuídas no período.</p>}
                </section>
              </div>
            </>
          ))}
        {tab === "quality" && (
          <Quality
            data={data}
            ask={() =>
              prompt(
                "Quais são as objeções e oportunidades de qualificação desta amostra?",
              )
            }
            leads={analysis?.leads ?? data.leads}
          />
        )}
        {tab === "ai" && (
          <>
            <div className={s.banner + " " + s.between}>
              <div className={s.person} style={{ flex: "1 1 22rem" }}>
                <Image
                  src="/agent-portraits/rafael.webp"
                  className={s.avatar}
                  alt=""
                  width={44}
                  height={44}
                />
                <div>
                  <small>Equipe de marketing · Consultoria</small>
                  <h2>
                    {analysis ? "Análise da IA" : "Leitura dos indicadores"}
                  </h2>
                  <p style={{ whiteSpace: "pre-line" }}>
                    {analysis?.summary ||
                      data.recommendations[0] ||
                      "Selecione uma pergunta para iniciar a análise."}
                  </p>
                </div>
              </div>
              <Button disabled={!owner} onClick={() => prompt()}>
                <Sparkles size={15} />
                Explorar dados
              </Button>
            </div>
            <Advisor
              data={data}
              goals={props.setup?.goals}
              ask={prompt}
              task={prepare}
            />
            <section className={s.card}>
              <Head title="Equipe de marketing" icon={UsersRound} />
              <p>
                Escolha uma especialidade para orientar a análise. Os
                especialistas de tráfego do site e SEO usam os dados da
                propriedade selecionada.
              </p>
              <div className={s.specialists}>
                {advisors
                  .filter(
                    (a) =>
                      !a.network ||
                      ((!provider || provider === a.network) &&
                        accounts.some(
                          (x) =>
                            x.provider === a.network &&
                            x.currency === data.currency,
                        )),
                  )
                  .map((a) => (
                    <button
                      key={a.name}
                      type="button"
                      onClick={() => {
                        if (a.area) {
                          go(a.area);
                          return;
                        }
                        prompt(a.question);
                        choose(a);
                      }}
                    >
                      <strong>{a.name}</strong>
                      <small>{a.role}</small>
                    </button>
                  ))}
              </div>
            </section>
            <div className={s.two}>
              <section className={s.card}>
                <Head title="Plano de ação" icon={ListChecks} />
                <p>
                  Alertas e sugestões com base nos indicadores. Revise antes de
                  criar tarefas.
                </p>
                {highlights.map((text, i) => (
                  <div className={s.agent + " " + s.line} key={text}>
                    <Image
                      alt=""
                      src={
                        "/agent-portraits/" +
                        ["sofia", "arthur", "bianca"][i % 3] +
                        ".webp"
                      }
                      width={40}
                      height={40}
                      className={s.avatar}
                    />
                    <div>
                      <h3>
                        {data.alerts.includes(text)
                          ? "Atenção"
                          : "Oportunidade"}{" "}
                      </h3>
                      <p>{text}</p>
                      <div className={s.between + " mt-2"}>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            go(
                              data.alerts.includes(text)
                                ? "accounts"
                                : "campaigns",
                            )
                          }
                        >
                          Ver dados <ArrowRight size={14} />
                        </Button>
                        {completed.includes(text) ? (
                          <span className={s.badge}>Tarefa criada</span>
                        ) : (
                          owner && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                warn("");
                                prepare(text);
                              }}
                            >
                              <ClipboardList size={14} />
                              Preparar tarefa
                            </Button>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </section>
              <div className={s.stack}>
                <div className={s.card}>
                  <Head icon={Wallet} title="Receita atribuída" />
                  <b className={s.value}>{money(data.totals.revenue)}</b>
                  <p>
                    {data.totals.paid > 0
                      ? money(data.totals.paid) + " em recebimentos vinculados."
                      : "Sem recebimentos vinculados no período."}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => go("quality")}
                  >
                    Revisar qualidade dos leads
                  </Button>
                </div>
                <div className={s.card}>
                  <Head icon={ShieldCheck} title="Modo consultor" />
                  <p>
                    O painel sugere ações sem alterar orçamentos, campanhas ou
                    classificações no funil. A análise gerada fica nesta sessão
                    do painel.
                  </p>
                </div>
              </div>
            </div>
          </>
        )}
        {tab === "accounts" && (
          <Accounts
            data={data}
            accounts={accounts}
            selected={account || props.section ? undefined : provider}
            error={adsError}
            owner={owner}
            view={(a) => filter(days, a.currency, a, "campaigns")}
          />
        )}
        {(task !== null || question !== null) && (
          <CrmDialog
            compact
            icon={task ? ClipboardList : Sparkles}
            title={task ? "Revisar tarefa" : "Pergunte aos seus dados"}
            onClose={() => {
              prepare(null);
              ask(null);
            }}
            busy={busy}
            footer={
              <>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    prepare(null);
                    ask(null);
                  }}
                >
                  Cancelar
                </Button>
                <Button
                  disabled={busy || !(task || question?.trim())}
                  onClick={submit}
                >
                  {busy
                    ? "Aguarde…"
                    : task
                      ? "Criar tarefa"
                      : "Autorizar e analisar"}
                </Button>
              </>
            }
          >
            <div className={s.form}>
              <p>
                {date(data.start)} – {date(data.end)} ·{" "}
                {selection?.name || data.currency}
              </p>
              {task ? (
                <>
                  <div className={s.note}>{task}</div>
                  <p>Cria uma tarefa interna para acompanhar a recomendação.</p>
                </>
              ) : (
                <>
                  <strong>
                    {advisor.name} · {advisor.role}
                  </strong>
                  <textarea
                    aria-label="Sua pergunta"
                    data-dialog-autofocus
                    rows={4}
                    maxLength={800}
                    value={question ?? ""}
                    onChange={(e) => ask(e.target.value)}
                  />
                  <div className={s.row}>
                    {[
                      "Como melhorar a conversão?",
                      "Qual campanha trouxe mais receita?",
                      "Quais objeções são mais comuns?",
                    ].map((q) => (
                      <Button
                        variant="outline"
                        key={q}
                        disabled={busy}
                        onClick={() => ask(q)}
                      >
                        {q}
                      </Button>
                    ))}
                  </div>
                  <p>
                    Ao autorizar, sua pergunta, os indicadores e uma amostra de
                    conversas de até 15 leads poderão ser enviados ao provedor
                    de IA configurado no CRM. A consulta pode consumir créditos.
                    Confira se você tem autorização para compartilhar esses
                    dados.
                  </p>
                </>
              )}
              {error && (
                <p role="alert" className={s.note}>
                  {error}
                </p>
              )}
            </div>
          </CrmDialog>
        )}
      </div>
    </div>
  );
}
