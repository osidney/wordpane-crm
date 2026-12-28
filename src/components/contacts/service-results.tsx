"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { ArrowRight, BriefcaseBusiness, ChartLine, ChartPie, ChevronRight, Layers, Repeat2 } from "lucide-react";
import { dealLabel, dealValue, servicePath, serviceStates, serviceTotals, type Deal } from "@/lib/client-services";
import { formatMoneyCents } from "@/lib/money";
import styles from "./service-results.module.css";

type Payment = { deal: string; date: string; paidAt?: string | null; amount: number; status: string };
type Props = { deals: Deal[]; payments: Payment[]; finance: boolean; contactId?: string };
type Row = { period: string; amount: number; count: number; accumulated: number };
type Group = "all" | "won" | "open";

const money = (amount: number) => formatMoneyCents(amount, "BRL");
const target = (id: string, contact?: string) => contact
  ? servicePath(contact, id) : "/pipeline?oferta=" + encodeURIComponent(id);
const monthFormat = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });
const month = (period: string) => monthFormat.format(new Date(period + "-01T00:00:00Z")).replace(". de ", "/").replace(".", "");

function isoDate(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// A competência é só uma referência para cobranças pagas sem data de recebimento.
export function servicePaymentHistory(payments: Payment[], visible: Set<string>) {
  const paid = new Map<string, Row>(), due = new Map<string, Row>();
  let undated = 0;
  for (const payment of payments) {
    if (!visible.has(payment.deal) || payment.status !== "Paga" || !Number.isSafeInteger(payment.amount) || payment.amount < 0) continue;
    const settled = isoDate(payment.paidAt);
    const date = settled ? payment.paidAt : payment.date;
    if (!isoDate(date)) { undated++; continue; }
    const series = settled ? paid : due;
    const period = date.slice(0, 7);
    const row = series.get(period) ?? { period, amount: 0, count: 0, accumulated: 0 };
    row.count++;
    row.amount += payment.amount;
    series.set(period, row);
  }
  function ordered(series: Map<string, Row>) {
    let total = 0;
    return Array.from(series.values()).sort((a, b) => a.period.localeCompare(b.period))
      .map(row => ({ ...row, accumulated: total += row.amount }));
  }
  return { paid: ordered(paid), due: ordered(due), undated };
}

function HistoryChart({ rows, due }: { rows: Row[]; due: boolean }) {
  const gradient = useId();
  const last = rows[rows.length - 1]!;
  const shown = rows.slice(-6);
  const dots = shown.map((row, index) => ({
    ...row, x: shown.length === 1 ? 50 : index * 100 / (shown.length - 1),
    y: 100 - row.accumulated * 100 / Math.max(1, last.accumulated),
  }));
  const points = dots.map(point => point.x + "," + point.y).join(" ");
  const count = rows.reduce((sum, row) => sum + row.count, 0);
  return <>
    <div className={styles.total}>
      <strong>{money(last.accumulated)}</strong>
      <small>{count} {count === 1 ? "cobrança paga" : "cobranças pagas"} até {month(last.period)}</small>
    </div>
    <div className={styles.chart} role="img"
      aria-label={dots.map(dot => month(dot.period) + " · " + money(dot.accumulated)).join(", ")}>
      {dots.length > 1 && <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        <defs><linearGradient id={gradient} x1="0%" x2="0%" y1="0%" y2="100%">
          <stop offset="0%" stopColor="currentColor" stopOpacity=".2" />
          <stop offset="100%" stopColor="currentColor" stopOpacity=".015" />
        </linearGradient></defs>
        <polygon points={"0,100 " + points + " 100,100"} fill={`url(#${gradient})`} />
        <polyline points={points} stroke="currentColor" strokeWidth={2.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" fill="none" />
      </svg>}
      {dots.map(dot => <div key={dot.period} style={{ left: dot.x + "%" }} aria-hidden>
        <span style={{ top: dot.y + "%" }} title={month(dot.period) + " · " + money(dot.accumulated)}>
          <b>{money(dot.accumulated)}</b>
        </span>
        <time dateTime={dot.period}>{month(dot.period)}</time>
      </div>)}
    </div>
    <details className={styles.history}>
      <summary>{rows.length > 6 ? "Ver todo o histórico" : "Detalhar por mês"}</summary>
      <table>
        <thead><tr><th scope="col">{due ? "Vencimento" : "Recebimento"}</th><th scope="col">No mês</th><th scope="col">Acumulado</th></tr></thead>
        <tbody>{rows.map(row => <tr key={row.period}>
          <th scope="row">{month(row.period)}</th><td>{money(row.amount)}</td><td>{money(row.accumulated)}</td>
        </tr>)}</tbody>
      </table>
    </details>
  </>;
}

function Receipts({ deals, payments }: Pick<Props, "deals" | "payments">) {
  const [choice, setChoice] = useState("");
  const [basis, setBasis] = useState("paid");
  const selected = deals.find(deal => deal.id === choice);
  const history = servicePaymentHistory(payments, new Set(selected ? [selected.id] : deals.map(d => d.id)));
  const due = history.due.length > 0 && (!history.paid.length || basis === "due");
  const rows = due ? history.due : history.paid;
  return <section className={styles.panel}>
    <header>
      <h2><ChartLine size={18} aria-hidden />Recebimentos acumulados</h2>
      {deals.length > 0 && <select value={selected?.id ?? ""} aria-label="Filtrar recebimentos por serviço"
        onChange={event => { setChoice(event.target.value); setBasis("paid"); }}>
        <option value="">Todos os serviços</option>
        {deals.map(deal => <option key={deal.id} value={deal.id}>
          {dealLabel(deal)} · #{deal.id.slice(-6).toUpperCase()}
        </option>)}
      </select>}
    </header>
    <div className={styles.content}>
      {history.due.length > 0 && history.paid.length > 0 && <div className={styles.switches} role="group" aria-label="Data usada no gráfico">
        <button type="button" aria-pressed={!due} onClick={() => setBasis("paid")}>Por recebimento</button>
        <button type="button" aria-pressed={due} onClick={() => setBasis("due")}>Por vencimento</button>
      </div>}
      {rows.length > 0 ? <>
        {due && <p>Por competência de vencimento. Estas cobranças estão pagas, mas não têm data de recebimento registrada.</p>}
        {!due && history.due.length > 0 && <p>Itens pagos sem data de recebimento aparecem separadamente em “Por vencimento”.</p>}
        <HistoryChart key={(selected?.id ?? "") + due} rows={rows} due={due} />
      </> : !history.undated && <p>Ainda não há pagamentos registrados para esta seleção.</p>}
      {history.undated > 0 && <p>Pagamentos sem nenhuma data válida ficam fora do gráfico ({history.undated}).</p>}
    </div>
  </section>;
}

const colors = ["var(--accent)", "var(--wp-blue)", "var(--wp-amber)", "var(--wp-teal)", "var(--wp-violet)"];

function Potential({ deals, contactId }: Pick<Props, "deals" | "contactId">) {
  const [choice, setChoice] = useState("");
  const priced = deals.filter(deal => deal.currency && (deal.amount ?? 0) > 0);
  const currencies = Array.from(new Set(priced.map(deal => deal.currency!)));
  const currency = currencies.includes(choice) ? choice : currencies[0] ?? "";
  const shown = priced.filter(deal => deal.currency === currency).sort((a,b) => b.amount! - a.amount!);
  const total = shown.reduce((sum, deal) => sum + deal.amount!, 0);
  let offset = 0;
  const portions = shown.map((deal, i) => {
    const previous = offset;
    const fraction = 100 * deal.amount! / total;
    offset += fraction;
    return { deal, fraction, previous, color: colors[i % colors.length] };
  });
  return <section className={styles.panel}>
    <header>
      <h2><ChartPie size={18} aria-hidden />Potencial mensal</h2>
      {currencies.length > 1 && <select aria-label="Moeda do potencial mensal" value={currency} onChange={e => setChoice(e.target.value)}>
        {currencies.map(code => <option key={code} value={code}>{code}</option>)}
      </select>}
      <Link href={contactId ? "/pipeline?contato=" + encodeURIComponent(contactId) : "/pipeline"}>Ver funil <ArrowRight size={14} aria-hidden /></Link>
    </header>
    {total > 0 ? <div className={styles.potential}>
      <div className={styles.ring}>
        <svg aria-hidden viewBox="0 0 120 120">
          {portions.map(({deal, color, previous, fraction}) => <circle key={deal.id} cx="60" cy="60" r="51" pathLength="100"
            transform="rotate(-90 60 60)" fill="none" stroke={color} strokeWidth="12"
            strokeDasharray={`${fraction} ${100-fraction}`} strokeDashoffset={-previous} />)}
        </svg>
        <strong>{formatMoneyCents(total, currency)}<small>por mês</small></strong>
      </div>
      <div className={styles.legend}>
        {portions.map(({deal, color, fraction}) => <Link key={deal.id} href={target(deal.id,contactId)}>
          <i style={{background: color}} aria-hidden />
          <span>{dealLabel(deal)}<strong>{formatMoneyCents(deal.amount, currency)}</strong></span>
          <small>{fraction.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%</small>
        </Link>)}
      </div>
    </div> : <p className={styles.content}>{deals.length ? "Sem valor mensal definido para o gráfico." : "Nenhuma negociação mensal em aberto."}</p>}
  </section>;
}

export function ServiceResults({ deals, payments, finance, contactId }: Props) {
  const [group, setGroup] = useState<Group>("all");
  const summary = serviceTotals(deals);
  const rows = group === "won" ? summary.won : group === "open" ? summary.open : deals;
  const tabs = [["all", "Todos", deals.length], ["won", "Contratados", summary.won.length], ["open", "Em aberto", summary.open.length]] as const;
  const closed = deals.length - summary.open.length;
  return <div className={styles.results}>
    {finance && <Receipts deals={deals} payments={payments} />}
    <Potential deals={summary.possibleMonthly} contactId={contactId} />
    <section className={styles.panel}>
      <header>
        <h2><Layers size={18} aria-hidden />Serviços e negócios</h2>
        <div className={styles.switches} role="group" aria-label="Filtrar negociações">
          {tabs.map(([value, title, count]) => <button type="button" key={value}
            onClick={() => setGroup(value)} aria-pressed={group === value}>{title} · {count}</button>)}
        </div>
      </header>
      <div className={styles.headings} aria-hidden><span>Serviço</span><span>Cobrança</span><span>Valor</span><span>Situação</span></div>
      {rows.map(deal => {
        const monthly = deal.cycle === "monthly";
        return <Link key={deal.id} className={styles.row} href={target(deal.id, contactId)}
          data-kind={deal.kind} data-state={deal.state}>
          <span className={styles.service}>{monthly ? <Repeat2 size={16} aria-hidden /> : <BriefcaseBusiness size={16} aria-hidden />}
            <span>{dealLabel(deal)}<small>#{deal.id.slice(-6).toUpperCase()}</small></span>
          </span>
          <span>{monthly ? "Mensal" : "Única"}</span>
          <strong>{dealValue(deal)}</strong>
          <span className={styles.state}>{deal.kind === "won" ? serviceStates[deal.state] : deal.stage}</span>
          <ChevronRight size={15} aria-hidden />
        </Link>;
      })}
      {!rows.length && <p className={styles.content}>Nenhuma negociação para este filtro.</p>}
      <footer>
        <span>Conversão entre encerradas · {closed ? Math.round(100 * summary.won.length / closed) + "%" : "Sem fechamentos"}</span>
        <Link href="/results">Resultados gerais <ArrowRight size={14} aria-hidden /></Link>
      </footer>
    </section>
  </div>;
}
