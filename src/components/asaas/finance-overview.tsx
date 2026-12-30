"use client";

import Link from "next/link";
import { useId } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  CircleDollarSign,
  Clock3,
  FilePenLine,
  Hourglass,
  ReceiptText,
  Repeat2,
  Utensils,
  Wallet,
} from "lucide-react";
import { formatBRL } from "@/server/asaas/types";
import { type FinanceRow } from "@/lib/finance-ledger";
import { financeTotals, monthSeries, receivedByOrigin } from "@/lib/finance-overview";
import { initials } from "@/lib/utils";
import { Metric, MetricGrid } from "@/components/ui/metric";
import type { Ledger } from "./finance-ledger";
import s from "./finance.module.css";

const chargesUrl = "/recorrencias?aba=cobrancas";
const sources = {
  Assinatura: Repeat2,
  Proposta: FilePenLine,
  Direta: ReceiptText,
  Cardápio: Utensils,
};
const dayLabel = new Intl.DateTimeFormat("pt-BR", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const monthLabel = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" });

export function FinanceMetrics({
  rows,
  onSelect,
}: {
  rows: FinanceRow[];
  onSelect?: (status: string) => void;
}) {
  const { amounts, counts } = financeTotals(rows);
  const items = [
    { key: "all", label: "Total cobrado", icon: ReceiptText, tone: "violet" },
    onSelect
      ? ({ key: "received", label: "Recebido", icon: CircleDollarSign, tone: "teal" } as const)
      : ({ key: "confirmed", label: "A compensar", icon: Hourglass, tone: "amber" } as const),
    { key: "pendentes", label: "A receber", icon: CalendarDays, tone: "blue" },
    { key: "overdue", label: "Em atraso", icon: Clock3, tone: "danger" },
  ] as const;

  return (
    <div className={s.metrics}>
      <MetricGrid>
        {items.map(({ key, icon, tone, label }) => {
          const metric = (
            <Metric label={label} icon={icon} value={formatBRL(amounts[key])} tone={tone}>
              <span className={s.metricInfo}>
                {counts[key]} {counts[key] === 1 ? "cobrança" : "cobranças"}
                {key === "pendentes" && " · inclui atrasos"}
              </span>
            </Metric>
          );
          // The indicator remains a single keyboard target.
          return (
            <div key={key} className={s.indicator}>
              {metric}
              {onSelect ? (
                <button
                  type="button"
                  aria-label={"Filtrar por " + label}
                  onClick={() => onSelect(key)}
                />
              ) : (
                <Link
                  aria-label={"Ver cobranças · " + label}
                  href={chargesUrl + "&situacao=" + key}
                />
              )}
              <ArrowUpRight size={14} aria-hidden />
            </div>
          );
        })}
      </MetricGrid>
    </div>
  );
}

function MonthlyReceipts({ rows, today }: Pick<Ledger, "rows" | "today">) {
  const gradient = useId();
  const series = monthSeries(rows, today);
  const total = series.at(-1) ?? 0;
  const month = monthLabel.format(new Date(today + "T12:00:00Z"));
  const points = series.map(
    (value, index) =>
      [((index + 1) * 450) / series.length, 82 - (value / Math.max(total, 1)) * 72] as const,
  );
  const line = "M0 82 " + points.map(([x, y]) => "L" + x + " " + y).join(" ");
  return (
    <section className={s.hero} aria-label="Recebimentos do mês por vencimento">
      <div className={s.intro}>
        <h2>
          <Wallet size={17} aria-hidden />
          Recebido
        </h2>
        <strong>{formatBRL(total)}</strong>
        <p>
          Faturas com vencimento em {month} de {today.slice(0, 4)}
        </p>
        <Link href={chargesUrl + "&vencimento=mes&situacao=received"}>
          Ver recebimentos <ArrowRight size={16} aria-hidden />
        </Link>
      </div>
      <div className={s.trend}>
        <div>
          <span>Acumulado por vencimento</span>
          <span>{month}</span>
        </div>
        <svg
          viewBox="0 0 450 90"
          preserveAspectRatio="none"
          role="img"
          aria-label={
            "Recebido por dia de vencimento em " + month + ", total de " + formatBRL(total)
          }
        >
          <defs>
            <linearGradient id={gradient} x2="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".34" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[10, 34, 58, 82].map((y) => (
            <path
              key={y}
              d={"M0 " + y + "H450"}
              fill="none"
              stroke="currentColor"
              strokeDasharray="3 5"
              opacity=".24"
            />
          ))}
          <path d={line + " L450 90H0Z"} fill={"url(#" + gradient + ")"} />
          <path
            d={line}
            stroke="currentColor"
            fill="none"
            strokeWidth="2.5"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        <div aria-hidden>
          {[1, 8, 15, 22, series.length].map((v) => (
            <span key={v}>
              {String(v).padStart(2, "0")} {month.slice(0, 3)}
            </span>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FinanceOverview({ data }: { data: Ledger }) {
  const { rows, today } = data;
  const pending = rows.filter((row) => row.state === "open" || row.state === "overdue");
  const received = receivedByOrigin(rows);
  const total = received.reduce((sum, item) => sum + item.cents, 0);
  return (
    <>
      <MonthlyReceipts rows={rows} today={today} />
      <div className={s.summary}>
        <h2>Carteira de cobranças</h2>
        <small>Todos os vencimentos</small>
      </div>
      <FinanceMetrics rows={rows} />
      <div className={s.split}>
        <section className={s.panel}>
          <div className={s.bar}>
            <h2>
              <CalendarClock size={18} aria-hidden />
              Vencimentos <span>{pending.length}</span>
            </h2>
            <Link href={chargesUrl + "&situacao=pendentes"}>
              Ver todos <ArrowRight size={14} aria-hidden />
            </Link>
          </div>
          {pending.slice(0, 5).map((row) => {
            const late = row.state === "overdue";
            return (
              <Link
                className={s.due}
                key={row.id}
                href={chargesUrl + "&cobranca=" + encodeURIComponent(row.id)}
              >
                <span className={s.avatar} aria-hidden>
                  {initials(row.name)}
                </span>
                <span className={s.person}>
                  <b>{row.name}</b>
                  <small>{row.orderLabel || row.title}</small>
                </span>
                <span className={s.status} data-state={row.state}>
                  {late ? "Em atraso" : row.due === today ? "Vence hoje" : "Em aberto"}
                </span>
                <span className={s.amount}>
                  <b>{formatBRL(row.cents)}</b>
                  <small>
                    {row.due === today
                      ? "Hoje"
                      : row.due.slice(0, 4) === today.slice(0, 4)
                        ? dayLabel.format(new Date(row.due + "T12:00:00Z"))
                        : row.due.split("-").reverse().join("/")}
                  </small>
                </span>
                <ChevronRight size={15} aria-hidden />
              </Link>
            );
          })}
          {!pending.length && <p className={s.empty}>Nenhuma cobrança em aberto ou em atraso.</p>}
        </section>
        <section className={s.panel}>
          <div className={s.bar}>
            <h2>
              <ChartNoAxesCombined size={18} aria-hidden />
              Recebido por origem
            </h2>
          </div>
          {received.map(({ origin, cents }) => {
            const Icon = sources[origin];
            return (
              <Link
                key={origin}
                className={s.source}
                data-origin={origin}
                href={chargesUrl + "&situacao=received&origem=" + encodeURIComponent(origin)}
              >
                <span>
                  <Icon size={16} aria-hidden />
                  {origin}
                  <b>{formatBRL(cents)}</b>
                </span>
                <span className={s.track}>
                  <span style={{ width: (100 * cents) / total + "%" }} />
                </span>
              </Link>
            );
          })}
          {total ? (
            <div className={s.sum}>
              Total recebido <b>{formatBRL(total)}</b>
            </div>
          ) : (
            <p className={s.empty}>As origens serão exibidas após o primeiro recebimento.</p>
          )}
        </section>
      </div>
    </>
  );
}
