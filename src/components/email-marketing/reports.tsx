"use client";

import { useId, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  ChartColumn,
  ChartNoAxesCombined,
  ChartSpline,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleDollarSign,
  Columns3,
  FlaskConical,
  Info,
  Link as LinkIcon,
  ListFilter,
  Mail,
  MailCheck,
  MailOpen,
  MousePointerClick,
  Package,
  Plus,
  Route,
  Send,
  ShoppingBag,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { PageControls } from "@/components/ui/page-controls";
import { formatMoneyCents } from "@/lib/money";
import { metrics, stateNames, type Report, type Sale, type Stats } from "@/lib/email-marketing/campaign";
import "./reports.css";

type ReportProps = {
  view: "overview" | "results" | "crm";
  items: Report[];
  currency: string;
  includeSales: boolean;
  selected: string | null;
  onReport: (id: string) => void;
  onCampaigns: () => void;
  onNew?: () => void;
  canSend?: boolean;
};
type Day = Report["days"][number];
type Display = Pick<ReportProps, "currency" | "includeSales">;
type Tone = "green" | "purple" | "blue" | "amber";
type Totals = Pick<
  Stats,
  "sent" | "accepted" | "delivered" | "clicks" | "opens" | "deals" | "sales" | "cents" | "bounces"
>;
const colors: Tone[] = ["green", "purple", "blue", "amber"];
const tone = (color: Tone) => ({ "--rp": "var(--" + color + ")" }) as CSSProperties;
const num = (value: number) => value.toLocaleString("pt-BR");
const percent = (value: number, total: number) =>
  total > 0 ? (value / total).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 }) : "—";
const width = (value: number, total: number) =>
  (total > 0 ? Math.min(100, Math.max(0, (100 * value) / total)) : 0) + "%";
const money = (cents: number | null, currency: string) => formatMoneyCents(cents, currency) ?? "Sem valor";
const dayFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "short",
  year: "numeric",
  timeZone: "America/Sao_Paulo",
});
const momentFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});
const formatTime = (date: string, long = false) =>
  (long ? momentFormatter : dayFormatter).format(new Date(date));
const initial = (contact: string) =>
  contact
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s.charAt(0))
    .join("")
    .toLocaleUpperCase("pt-BR") || "?";

function aggregate(items: Report[]): Totals {
  const totals: Totals = {
    sent: 0,
    accepted: 0,
    delivered: 0,
    clicks: 0,
    opens: 0,
    deals: 0,
    sales: 0,
    cents: 0,
    bounces: 0,
  };
  for (const item of items) {
    for (const key of Object.keys(totals) as (keyof Totals)[]) totals[key] += item.stats[key];
  }
  return totals;
}

function Header({
  icon: Icon,
  title,
  caption,
  children,
}: {
  icon: LucideIcon;
  title: string;
  caption?: string;
  children?: ReactNode;
}) {
  return (
    <div className="panelHead">
      <span className="tagIcon">
        <Icon size={18} />
      </span>
      <div className="fill">
        <h2>{title}</h2>
        {caption && <p className="sub">{caption}</p>}
      </div>
      {children}
    </div>
  );
}

function Attribution() {
  const [show, setShow] = useState(false);
  return (
    <>
      <button type="button" className="textAction" onClick={() => setShow(true)}>
        <Info size={15} />
        Como atribuímos as vendas
      </button>
      {show && (
        <CrmDialog title="Atribuição das vendas" icon={Info} onClose={() => setShow(false)}>
          <div className="stack">
            <h3>Último clique em até 7 dias</h3>
            <p>
              A venda fica com a última campanha em que o contato clicou nos sete dias anteriores ao
              fechamento. Enquanto a negociação está aberta, a referência é a data de criação.
            </p>
            <p>
              Cada venda ganha entra uma vez. Duas negociações do mesmo contato podem gerar duas vendas. A
              receita soma apenas valores na moeda da empresa.
            </p>
            <div className="hint">
              <Info size={16} />
              Aberturas estimadas e cliques de descadastro ficam fora da atribuição.
            </div>
          </div>
        </CrmDialog>
      )}
    </>
  );
}

function Paged<T>({
  items,
  limit = 8,
  label,
  children,
}: {
  items: T[];
  limit?: number;
  label: string;
  children: (t: T, index: number) => ReactNode;
}) {
  const [current, setPage] = useState(1);
  const pages = Math.ceil(items.length / limit);
  const page = Math.min(current, Math.max(1, pages)),
    offset = (page - 1) * limit;
  return (
    <>
      {items.slice(offset, offset + limit).map((t, i) => children(t, i + offset))}
      {pages > 1 && (
        <div className="repPagination">
          <PageControls
            page={page}
            pages={pages}
            label={label}
            previous={
              <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>
                <ChevronLeft />
                <span>Anterior</span>
              </button>
            }
            next={
              <button type="button" disabled={page === pages} onClick={() => setPage(page + 1)}>
                <span>Próxima</span>
                <ChevronRight />
              </button>
            }
          />
        </div>
      )}
    </>
  );
}

function Cards({
  stats: r,
  currency,
  includeSales,
  overview,
}: { stats: Totals; overview?: Report[] } & Display) {
  const list: [LucideIcon, string, keyof Totals, Tone, string][] = [];
  if (overview)
    list.push([
      Send,
      "E-mails enviados",
      "sent",
      "blue",
      num(overview.length) + (overview.length === 1 ? " campanha" : " campanhas"),
    ]);
  list.push([
    MailCheck,
    "Aceitos pelo SMTP",
    "accepted",
    "green",
    num(r.delivered) + " com entrega confirmada",
  ]);
  if (!includeSales && !overview)
    list.push([Send, "E-mails enviados", "sent", "blue", num(r.bounces) + " devoluções"]);
  list.push([
    MousePointerClick,
    "Cliques únicos",
    "clicks",
    "purple",
    overview?.length === 0 ? "Por destinatário" : percent(r.clicks, r.accepted) + " dos aceitos",
  ]);
  if (includeSales) {
    if (!overview) list.push([ShoppingBag, "Vendas ganhas", "sales", "amber", num(r.deals) + " negociações"]);
    list.push([
      CircleDollarSign,
      "Receita atribuída",
      "cents",
      "green",
      num(r.sales) + (r.sales === 1 ? " venda ganha" : " vendas ganhas"),
    ]);
  } else
    list.push([
      MailOpen,
      "Aberturas estimadas",
      "opens",
      "purple",
      overview?.length === 0 ? "Por destinatário" : percent(r.opens, r.accepted) + " dos aceitos",
    ]);
  return (
    <div className="cards4 repCards">
      {list.map(([Icon, label, key, color, note]) => {
        const samples = overview?.slice(0, 3).reverse() ?? [];
        const high = Math.max(1, ...samples.map((x) => x.stats[key]));
        return (
          <div className="panel repKpi" style={tone(color)} key={key}>
            <div>
              <span>
                <Icon size={17} />
              </span>
              {label}
            </div>
            <div className="repKpiVal">
              <strong>{key === "cents" ? money(r.cents, currency) : num(r[key])}</strong>
              {samples.length > 1 && high > 0 && (
                <div className="repSpark" aria-hidden="true">
                  {samples.map((x) => (
                    <span
                      key={x.campaign.id}
                      style={{ height: width(x.stats[key], high) }}
                      title={x.campaign.name}
                    />
                  ))}
                </div>
              )}
            </div>
            <p className="sub">{note}</p>
          </div>
        );
      })}
    </div>
  );
}

function Funnel({ stats: r, includeSales }: { stats: Totals; includeSales: boolean }) {
  const rows: [LucideIcon, string, number, number, Tone][] = [
    [MailCheck, "Aceitos pelo SMTP", r.accepted, r.sent, "blue"],
    [MousePointerClick, "Cliques únicos", r.clicks, r.accepted, "purple"],
  ];
  if (includeSales)
    rows.push(
      [Columns3, "Negociações", r.deals, r.clicks, "amber"],
      [ShoppingBag, "Vendas ganhas", r.sales, r.deals, "green"],
    );
  else
    rows.push(
      [MailOpen, "Aberturas estimadas", r.opens, r.accepted, "green"],
      [Send, "Devoluções", r.bounces, r.sent, "amber"],
    );
  return (
    <section className="panel repFunnel">
      <Header icon={ListFilter} title={includeSales ? "Funil de vendas" : "Entrega e engajamento"} />
      <div className="repFSteps">
        {rows.map(([Icon, label, n, d, t]) => (
          <div key={label} className="repFRow" style={tone(t)}>
            <span>
              <Icon size={16} />
            </span>
            <div className="fill">{label}</div>
            <b>{num(n)}</b>
            <small title={num(n) + " de " + num(d)}>{percent(n, d)}</small>
          </div>
        ))}
      </div>
      <p className="sub">
        {includeSales
          ? "Taxas sobre a etapa anterior. Um contato pode ter várias negociações."
          : "Cliques e aberturas sobre os aceitos. Aceites e devoluções sobre os envios."}
      </p>
    </section>
  );
}

// Cada abertura/clique aparece na data local da primeira interação por envio.
// A série usa as datas de Brasília já agrupadas pela API, sem converter o fuso duas vezes.
function Chart({ items }: { items: Report[] }) {
  const [key, series] = useState<"opens" | "clicks">("clicks");
  const [picked, select] = useState<Day>();
  const [weeks, setWeeks] = useState(0);
  const gradient = useId();
  const byDate = new Map<string, Day>();
  for (const r of items)
    for (const day of r.days) {
      const sum = byDate.get(day.date) ?? { date: day.date, clicks: 0, opens: 0 };
      sum.opens += day.opens;
      sum.clicks += day.clicks;
      byDate.set(day.date, sum);
    }
  const dates = [...byDate.keys()].sort();
  const format = (s: string) => s.slice(8) + "/" + s.slice(5, 7);
  const last = dates.at(-1);
  const title = key === "clicks" ? "Cliques únicos" : "Aberturas estimadas";
  const toggle = (
    <div className="repTabs">
      <button type="button" aria-pressed={key === "clicks"} onClick={() => series("clicks")}>
        Cliques
      </button>
      <button type="button" aria-pressed={key === "opens"} onClick={() => series("opens")}>
        Aberturas
      </button>
    </div>
  );
  const header = (
    <Header title="Engajamento após o envio" icon={ChartSpline}>
      {toggle}
    </Header>
  );
  if (!last)
    return (
      <section className="panel repChart" style={tone("green")}>
        {header}
        <p className="pad muted">O gráfico aparece com o primeiro clique ou abertura registrada.</p>
      </section>
    );
  const dayMs = 86400000;
  const maxWeeks = Math.floor((Date.parse(last) - Date.parse(dates[0]!)) / (7 * dayMs));
  const period = Math.min(weeks, maxWeeks);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(Date.parse(last) - (period * 7 + 6 - i) * dayMs).toISOString().slice(0, 10);
    return byDate.get(date) ?? { date, clicks: 0, opens: 0 };
  });
  const max = 4 * Math.ceil(Math.max(1, ...days.map((d) => d[key])) / 4);
  const y = (d: Day) => 100 - (100 * d[key]) / max;
  const path = days
    .map((d, i) =>
      i === 0
        ? "M0," + y(d)
        : `C${i * 100 - 50},${y(days[i - 1]!)} ${i * 100 - 50},${y(d)} ${i * 100},${y(d)}`,
    )
    .join(" ");
  const end = days[6]!.date;
  const compact = (n: number) =>
    n < 1000 ? num(n) : n.toLocaleString("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
  return (
    <section className="panel repChart" style={tone(key === "opens" ? "purple" : "green")}>
      {header}
      <div className="repDesc sub" aria-live="polite">
        <strong>{num(days.reduce((sum, x) => sum + x[key], 0))}</strong>
        {title.toLocaleLowerCase("pt-BR")} de {format(days[0]!.date)} a {format(end)}/{end.slice(0, 4)}
        {maxWeeks > 0 && (
          <div className="repWeeks">
            <button
              className="iconBtn"
              type="button"
              aria-label="Semana anterior"
              disabled={period >= maxWeeks}
              onClick={() => setWeeks(period + 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="iconBtn"
              type="button"
              aria-label="Próxima semana"
              disabled={!period}
              onClick={() => setWeeks(period - 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
      <div className="repGraph" role="group" aria-label={title + " por dia"}>
        {[0, 1, 2, 3, 4].map((n) => (
          <span key={n} className="repGrid" style={{ bottom: n * 25 + "%" }}>
            <span>{compact((n * max) / 4)}</span>
          </span>
        ))}
        <svg aria-hidden width="100%" height="100%" viewBox="0 0 600 100" preserveAspectRatio="none">
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="var(--rp)" stopOpacity=".22" />
              <stop offset="1" stopColor="var(--rp)" stopOpacity=".015" />
            </linearGradient>
          </defs>
          <path d={path + "V100H0Z"} fill={`url(#${gradient})`} />
          <path d={path} stroke="var(--rp)" fill="none" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
        </svg>
        {days.map((d, i) => (
          <div key={d.date}>
            <div className="repPt" style={{ left: (100 * i) / 6 + "%", top: y(d) + "%" }}>
              <button
                type="button"
                aria-label={format(d.date) + ", " + num(d[key]) + " " + title}
                onClick={() => select(d)}
              >
                <span>{compact(d[key])}</span>
              </button>
            </div>
            <div className="repTick" style={{ left: (100 * i) / 6 + "%" }}>
              {d.date.slice(8)}
              <span>/{d.date.slice(5, 7)}</span>
            </div>
          </div>
        ))}
      </div>
      {picked && (
        <CrmDialog
          title={format(picked.date) + "/" + picked.date.slice(0, 4)}
          icon={ChartSpline}
          onClose={() => select(undefined)}
        >
          <div className="stack">
            <div className="between">
              Aberturas estimadas<strong>{num(picked.opens)}</strong>
            </div>
            <div className="between">
              Cliques únicos<strong>{num(picked.clicks)}</strong>
            </div>
            <div className="hint">
              <Info size={16} />
              Um registro por destinatário e envio no dia da primeira interação, no horário de Brasília.
            </div>
          </div>
        </CrmDialog>
      )}
    </section>
  );
}

function Overview({ items, currency, includeSales, onReport, onCampaigns }: ReportProps) {
  const stats = aggregate(items);
  return (
    <div className="stack repView">
      <Cards overview={items} stats={stats} currency={currency} includeSales={includeSales} />
      <div className="repPair">
        <Chart items={items} />
        <Funnel stats={stats} includeSales={includeSales} />
      </div>
      <section className="panel">
        <Header icon={Send} title="Campanhas recentes">
          <button type="button" className="textAction" onClick={onCampaigns}>
            Ver campanhas <ArrowRight size={15} />
          </button>
        </Header>
        <div className="repTHead repRecord" aria-hidden>
          <span>Campanha</span>
          <span>Enviados</span>
          <span>Aceitos</span>
          <span>Cliques únicos</span>
          <span>{includeSales ? "Vendas" : "Aberturas"}</span>
          <span>{includeSales ? "Receita" : "Entregues"}</span>
          <span />
        </div>
        <Paged items={items} label="Campanhas recentes">
          {({ campaign: c, stats: r }, i) => (
            <button
              key={c.id}
              type="button"
              className="repRecord"
              onClick={() => onReport(c.id)}
              aria-label={"Ver resultados de " + c.name}
            >
              <span className="repInfo" style={tone(colors[i % colors.length]!)}>
                <span>
                  <Mail size={17} />
                </span>
                <span>
                  <strong>{c.name}</strong>
                  <small>
                    {stateNames[c.state]}
                    {c.mode !== "none" ? " · Teste A/B/C" : ""}
                  </small>
                </span>
              </span>
              <span>{num(r.sent)}</span>
              <span>{num(r.accepted)}</span>
              <span>
                {num(r.clicks)} <small>· {percent(r.clicks, r.accepted)}</small>
              </span>
              <span>{num(includeSales ? r.sales : r.opens)}</span>
              <span className="greenText">{includeSales ? money(r.cents, currency) : num(r.delivered)}</span>
              <ChevronRight size={15} />
            </button>
          )}
        </Paged>
      </section>
    </div>
  );
}
function Delivery({ r }: { r: Stats }) {
  const rows: [string, number, number | null][] = [
    ["Aceitos pelo SMTP", r.accepted, r.sent],
    ["Entregas confirmadas", r.delivered, r.sent],
    ["Aberturas estimadas", r.opens, r.accepted],
    ["Cliques únicos", r.clicks, r.accepted],
    ["Devoluções", r.bounces, r.sent],
    ["Descadastros", r.unsubs, r.accepted],
    ["Reclamações", r.complaints, r.accepted],
  ];
  if (r.pending) rows.push(["Na fila", r.pending, null]);
  if (r.skipped) rows.push(["Ignorados", r.skipped, null]);
  if (r.failed) rows.push(["Falhas", r.failed, null]);
  if (r.unknown) rows.push(["Envio sem confirmação", r.unknown, null]);
  return (
    <section className="panel">
      <Header title="Entrega e engajamento" icon={ChartNoAxesCombined} />
      <div className="repDelivery">
        {rows.map(([label, n, d]) => (
          <div key={label}>
            <span>{label}</span>
            <b>{num(n)}</b>
            <small>{d === null ? "" : percent(n, d)}</small>
          </div>
        ))}
        <p className="sub">
          Aceites, entregas e devoluções sobre envios. As demais taxas usam os aceites. Só o retorno do
          provedor confirma a entrega. A proteção de privacidade pode inflar as aberturas.
        </p>
      </div>
    </section>
  );
}

function Bar({
  label,
  n,
  total,
  winner,
  letter,
}: {
  label: string;
  n: number;
  total: number;
  winner: boolean;
  letter?: string;
}) {
  return (
    <div className="repBarRow" style={tone(winner ? "green" : "blue")}>
      {letter && <span>{letter}</span>}
      <div className="fill">
        <div className="between">
          <span>{label}</span>
          <strong>{percent(n, total)}</strong>
        </div>
        <div className="repTrack">
          <div style={{ width: width(n, total) }} />
        </div>
        <div className="sub">
          {num(n)} de {num(total)}
        </div>
      </div>
    </div>
  );
}

function LinkStats({ item }: { item: Report }) {
  return (
    <section className="panel repTest">
      <Header title="Cliques por link" icon={LinkIcon} />
      <div className="repBars">
        {item.links.length ? (
          <>
            <Paged items={item.links} label="Páginas de links" limit={5}>
              {(link, index) => (
                <Bar
                  key={link.url}
                  label={link.url}
                  n={link.clicks}
                  total={item.stats.clicks}
                  winner={!index}
                />
              )}
            </Paged>
            <div className="sub">
              Pessoas que clicaram no link entre as que clicaram na campanha. Um contato pode acessar vários
              links.
            </div>
          </>
        ) : (
          <div className="sub">Quando houver cliques, você verá aqui os endereços acessados.</div>
        )}
      </div>
    </section>
  );
}

function TestStats({
  item,
  includeSales,
  onCampaigns,
}: {
  item: Report;
  includeSales: boolean;
  onCampaigns?: () => void;
}) {
  const c = item.campaign;
  const metric = c.metric === "sales" && !includeSales ? "clicks" : c.metric;
  const name = c.mode === "subject" ? "assunto" : "conteúdo";
  const manual = c.state === "review";
  return (
    <section className="panel repTest">
      <Header title={`Teste de ${name} A/B/C`} icon={FlaskConical}>
        <span className={"badge" + (c.winner === null ? " gray" : "")}>
          {c.winner !== null ? "Versão " + "ABC"[c.winner] + " escolhida" : stateNames[c.state]}
        </span>
      </Header>
      <div className="repBars">
        <p className="sub">
          {metrics[metric]} por aceite na amostra · {c.hours} h de teste
        </p>
        {item.variants.map((r, i) => (
          <Bar
            key={i}
            label={c.mode === "subject" ? c.subjects[i] || "Sem assunto" : "Conteúdo " + "ABC"[i]}
            n={r[metric]}
            total={r.accepted}
            winner={c.winner === i}
            letter={"ABC"[i]}
          />
        ))}
        <p className="sub">
          Os números acumulados incluem interações após o fim do teste. A escolha automática considera apenas
          a janela de avaliação.
        </p>
        {manual && onCampaigns && (
          <button type="button" className="textAction" onClick={onCampaigns}>
            Escolher versão em Campanhas <ArrowRight size={15} />
          </button>
        )}
      </div>
    </section>
  );
}

function SaleHistory({
  item,
  sale,
  currency,
  close,
}: {
  item: Report;
  sale: Sale;
  currency: string;
  close: () => void;
}) {
  const steps: [LucideIcon, string, string, string][] = [
    [
      Mail,
      sale.sent,
      "E-mail enviado",
      item.campaign.name + (item.campaign.mode === "none" ? "" : " · Versão " + "ABC"[sale.variant]),
    ],
    [MousePointerClick, sale.click, "Clique rastreado", "Último clique antes da venda"],
    [Columns3, sale.created, "Negociação aberta", sale.product],
    [
      CircleCheck,
      sale.won!,
      "Venda ganha",
      sale.cents === null
        ? "Valor ausente ou em outra moeda"
        : money(sale.cents, currency) + " de receita atribuída",
    ],
  ];
  steps.sort((a, b) => Date.parse(a[1]) - Date.parse(b[1]));
  const hours = Math.max(0, Math.floor((Date.parse(sale.won!) - Date.parse(sale.click)) / 3600000));
  return (
    <CrmDialog
      title="Origem da venda"
      icon={ShoppingBag}
      onClose={close}
      footer={
        <Link className="act small green" href={"/pipeline?oferta=" + encodeURIComponent(sale.leadId)}>
          Abrir negociação <ArrowUpRight size={16} />
        </Link>
      }
    >
      <div className="stack">
        <div className="row">
          <span className="repInitials">{initial(sale.contact)}</span>
          <div>
            <h3>{sale.contact}</h3>
            <p className="sub">Contato do CRM</p>
          </div>
        </div>
        <hr />
        <div className="repHistory">
          {steps.map(([Icon, date, title, desc]) => (
            <div key={title} className="repFRow" style={tone("green")}>
              <span>
                <Icon size={17} />
              </span>
              <div className="fill">
                <strong>{title}</strong>
                <div className="sub">{desc}</div>
              </div>
              <small>{formatTime(date, true)}</small>
            </div>
          ))}
        </div>
        <div className="hint">
          <LinkIcon size={16} />O último clique ocorreu {hours ? num(hours) + " h" : "menos de uma hora"}{" "}
          antes do fechamento de {sale.product}.
        </div>
        <Attribution />
      </div>
    </CrmDialog>
  );
}

function Sales({ item, currency }: { item: Report; currency: string }) {
  const [picked, pick] = useState<string>();
  const sale = item.sales.find((x) => x.leadId === picked);
  return (
    <section className="panel">
      <Header
        icon={ShoppingBag}
        title="Vendas atribuídas"
        caption={
          num(item.stats.sales) + (item.stats.sales === 1 ? " venda" : " vendas") + " · Últimos registros"
        }
      >
        <Attribution />
      </Header>
      {item.sales.length ? (
        <Paged items={item.sales} label="Vendas atribuídas" limit={5}>
          {(s) => (
            <button key={s.leadId} type="button" className="repSale" onClick={() => pick(s.leadId)}>
              <span className="repInitials">{initial(s.contact)}</span>
              <span>
                <strong>{s.contact}</strong>
                <small>{s.won && formatTime(s.won)}</small>
              </span>
              <span>{s.product}</span>
              <span>
                <span className="badge">Ganha</span>
              </span>
              <b className="greenText">{money(s.cents, currency)}</b>
              <ChevronRight size={16} />
            </button>
          )}
        </Paged>
      ) : (
        <p className="pad muted">Nenhuma negociação ganha foi atribuída a esta campanha.</p>
      )}
      {sale && sale.won && (
        <SaleHistory item={item} sale={sale} close={() => pick(undefined)} currency={currency} />
      )}
    </section>
  );
}

function Details({
  item,
  items,
  currency,
  includeSales,
  canSend = true,
  onReport,
  onCampaigns,
}: ReportProps & { item: Report }) {
  const c = item.campaign;
  return (
    <div className="stack repView">
      <div className="between wrap repToolbar">
        <div className="row wrap">
          <h2>Resultados da campanha</h2>
          <span className="badge gray">{stateNames[c.state]}</span>
        </div>
        <div className="row wrap">
          {includeSales && (
            <Link className="act small" href="/results?tab=email-marketing">
              <ChartColumn size={15} />
              Resultados do CRM
            </Link>
          )}
          <div>
            <select
              value={c.id}
              aria-label="Campanha do relatório"
              onChange={(e) => onReport(e.target.value)}
            >
              {items.map(({ campaign }) => (
                <option key={campaign.id} value={campaign.id}>
                  {campaign.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
      <Cards stats={item.stats} currency={currency} includeSales={includeSales} />
      <div className="dual repDual">
        <Delivery r={item.stats} />
        {c.mode === "none" ? (
          <LinkStats item={item} />
        ) : (
          <TestStats
            item={item}
            onCampaigns={canSend ? onCampaigns : undefined}
            includeSales={includeSales}
          />
        )}
      </div>
      {includeSales && <Sales item={item} currency={currency} />}
      {c.mode !== "none" && <LinkStats item={item} />}
    </div>
  );
}

function Products({ items, currency, stats }: { items: Report[]; currency: string; stats: Totals }) {
  const products = new Map<string, { name: string; amount: number; count: number; unknown: number }>();
  for (const r of items)
    for (const sale of r.sales) {
      const row = products.get(sale.product) ?? { name: sale.product, amount: 0, count: 0, unknown: 0 };
      row.count++;
      row.amount += sale.cents ?? 0;
      if (sale.cents === null) row.unknown++;
      products.set(sale.product, row);
    }
  const list = Array.from(products.values()).sort((a, b) => b.amount - a.amount);
  return (
    <section className="panel">
      <Header
        icon={ChartColumn}
        title="Receita por produto"
        caption="Negociações ganhas no funil comercial"
      />
      <div className="pad stack">
        {list.length ? (
          <Paged items={list} label="Produtos por receita" limit={4}>
            {(row, i) => (
              <div className="crmProduct" key={row.name} style={tone(colors[i % colors.length]!)}>
                <div className="between">
                  <b className="row">
                    <Package size={16} />
                    {row.name}
                  </b>
                  <b>{money(row.amount, currency)}</b>
                </div>
                <div className="repTrack">
                  <div style={{ width: width(row.amount, stats.cents) }} />
                </div>
                <div className="between sub">
                  <span>
                    {num(row.count)} {row.count === 1 ? "venda" : "vendas"}
                    {row.unknown > 0 ? " · " + num(row.unknown) + " sem valor em " + currency : ""}
                  </span>
                  <span>{percent(row.amount, stats.cents)} da receita</span>
                </div>
              </div>
            )}
          </Paged>
        ) : (
          <p className="muted">A receita aparecerá aqui quando uma venda for atribuída a uma campanha.</p>
        )}
      </div>
    </section>
  );
}

function Consolidated({ items, currency }: ReportProps) {
  const [byRevenue, sort] = useState(true);
  const stats = aggregate(items);
  const value = (r: Stats) => (byRevenue ? r.cents : r.sales / Math.max(1, r.deals));
  const rank = [...items].sort((a, b) => value(b.stats) - value(a.stats));
  return (
    <div className="stack repView">
      <div className="between wrap">
        <div className="row wrap">
          <h2>Impacto nas vendas</h2>
          <span className="badge">E-mail marketing</span>
          <span className="badge gray">Todo o período</span>
        </div>
        <Attribution />
      </div>
      <Cards stats={stats} currency={currency} includeSales />
      <div className="dual repDual">
        <Products items={items} currency={currency} stats={stats} />
        <Funnel stats={stats} includeSales />
      </div>
      <section className="panel">
        <Header icon={Trophy} title="Campanhas por resultado">
          <div className="repTabs" style={tone("green")}>
            <button type="button" aria-pressed={byRevenue} onClick={() => sort(true)}>
              Receita
            </button>
            <button type="button" aria-pressed={!byRevenue} onClick={() => sort(false)}>
              Conversão
            </button>
          </div>
        </Header>
        <div className="rankHead rankTable">
          <span>Campanha</span>
          <span>Negociações</span>
          <span>Vendas</span>
          <span>Conversão</span>
          <span>Receita atribuída</span>
        </div>
        <Paged items={rank} label="Campanhas por resultado" key={String(byRevenue)}>
          {({ campaign: c, stats: r }, i) => (
            <Link
              className="rankTable"
              key={c.id}
              href={"/email-marketing?campanha=" + encodeURIComponent(c.id)}
            >
              <span className="row">
                <span className="tagIcon">{i + 1}</span>
                <span>
                  <b>{c.name}</b>
                  <small>{stateNames[c.state]}</small>
                </span>
              </span>
              <b>
                {num(r.deals)}
                <small>negociações</small>
              </b>
              <b>
                {num(r.sales)}
                <small>vendas</small>
              </b>
              <b>
                {percent(r.sales, r.deals)}
                <small>conversão</small>
              </b>
              <b className="greenText">{money(r.cents, currency)}</b>
              <ChevronRight size={15} />
            </Link>
          )}
        </Paged>
        <div className="crmNote sub">
          Conversão considera as vendas ganhas entre as negociações atribuídas à campanha. Cada venda é
          contabilizada uma vez.
        </div>
      </section>
    </div>
  );
}

function FirstCampaign({ items, currency, includeSales, onNew, onCampaigns, view }: ReportProps) {
  // Apenas rascunhos. Não contar campanhas que ainda não entraram na fila.
  const stats = aggregate([]);
  const hasDrafts = items.length > 0;
  return (
    <div className="stack repView">
      <Cards stats={stats} overview={[]} currency={currency} includeSales={includeSales} />
      <div className="repPair">
        <section className="panel repGettingStarted">
          <Header
            icon={Route}
            title={
              onNew
                ? hasDrafts
                  ? "Prepare seu primeiro envio"
                  : "Sua primeira campanha"
                : "Aguardando o primeiro envio"
            }
          />
          {onNew ? (
            <ol>
              <li>
                <b>Confirme o remetente</b>
                <p className="sub">
                  Confirme com a equipe se o remetente e o servidor SMTP já estão configurados.
                </p>
              </li>
              <li>
                <b>Escolha quem vai receber</b>
                <p className="sub">
                  Em Público, crie uma lista com os contatos do CRM que autorizaram o envio.
                </p>
              </li>
              <li>
                <b>Personalize o e-mail</b>
                <p className="sub">
                  Confira a prévia e salve o rascunho para a equipe revisar antes do envio.
                </p>
              </li>
            </ol>
          ) : (
            <p className="sub">Os resultados aparecerão aqui assim que a equipe enviar uma campanha.</p>
          )}
          <div className="row wrap">
            {hasDrafts && (
              <button type="button" className="act green" onClick={onCampaigns}>
                Ver rascunhos <ArrowRight size={16} />
              </button>
            )}
            {onNew && (
              <button type="button" className={hasDrafts ? "act" : "act green"} onClick={onNew}>
                <Plus size={16} />
                {view === "crm" ? "Abrir editor" : "Criar campanha agora"}
              </button>
            )}
          </div>
        </section>
        <Funnel stats={stats} includeSales={includeSales} />
      </div>
      {hasDrafts ? (
        <section className="panel">
          <Header icon={Mail} title="Rascunhos recentes">
            <button className="textAction" type="button" onClick={onCampaigns}>
              Ver campanhas <ArrowRight size={15} />
            </button>
          </Header>
          {items.slice(0, 3).map(({ campaign }, index) => (
            <div key={campaign.id} className="repDraft">
              <div className="repInfo fill" style={tone(colors[index]!)}>
                <span>
                  <Mail size={16} />
                </span>
                <span>
                  <strong>{campaign.name}</strong>
                  <small>{campaign.listName || "Público a definir"}</small>
                </span>
              </div>
              <small>Atualizado em {formatTime(campaign.updatedAt)}</small>
            </div>
          ))}
        </section>
      ) : (
        <section className="panel">
          <Header icon={ChartSpline} title="Após o primeiro envio">
            {includeSales && <Attribution />}
          </Header>
          <div className="repGuides">
            <div style={tone("blue")}>
              <MailCheck size={18} />
              <b>Entrega</b>
              <p className="sub">
                O servidor aceita o envio. A confirmação da entrega depende do retorno do provedor.
              </p>
            </div>
            <div style={tone("purple")}>
              <MousePointerClick size={18} />
              <b>Engajamento</b>
              <p className="sub">Acompanhe os cliques por link e as aberturas estimadas de cada campanha.</p>
            </div>
            <div style={tone("green")}>
              {includeSales ? <ShoppingBag size={18} /> : <FlaskConical size={18} />}
              <b>{includeSales ? "Vendas" : "Teste A/B/C"}</b>
              <p className="sub">
                {includeSales
                  ? "Veja as negociações e a receita atribuídas ao último clique em até sete dias."
                  : "Compare assuntos ou conteúdos para escolher a versão com o melhor resultado."}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

export function EmailReports(props: ReportProps) {
  const { items, view, includeSales, selected, onCampaigns } = props;
  if (view === "crm" && !includeSales)
    return (
      <section className="panel pad muted">
        Seu perfil precisa de acesso aos resultados e ao funil para ver as vendas atribuídas.
      </section>
    );
  const active = items.filter((x) => x.stats.total > 0 || x.campaign.state !== "draft");
  const chosen = selected ? items.find((x) => x.campaign.id === selected) : active[0];
  if (view === "results" && chosen) return <Details key={chosen.campaign.id} {...props} item={chosen} />;
  if (view === "results" && selected)
    return (
      <section className="panel pad stack">
        <h2>Campanha indisponível</h2>
        <div>
          <button className="act" type="button" onClick={onCampaigns}>
            Ver campanhas
          </button>
        </div>
      </section>
    );
  if (!active.length) return <FirstCampaign {...props} />;
  return view === "crm" ? <Consolidated {...props} items={active} /> : <Overview {...props} items={active} />;
}
