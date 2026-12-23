"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { Metric, MetricGrid } from "@/components/ui/metric";
import { useEffect, useId, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  Link2,
  BriefcaseBusiness,
  CircleDollarSign,
  Clock3,
  ReceiptText,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { financeStates, withinDuePeriod } from "@/lib/finance-ledger";
import type { financeLedger } from "@/server/asaas/finance";
import { formatBRL } from "@/server/asaas/types";
import { Button, buttonVariants } from "@/components/ui/button";
import styles from "./recurring-dashboard.module.css";
type Ledger = Awaited<ReturnType<typeof financeLedger>>;
const api = "/api/asaas/financeiro";
const date = (s: string) => s.split("-").reverse().join("/");
export type LedgerFilters = { status: string; period: string; query: string; through?: string };
export function FinanceLedger({
  version,
  initialFilters,
  openSubscription,
}: {
  version: number;
  initialFilters?: LedgerFilters;
  openSubscription: (id: string) => void;
}) {
  const [data, setData] = useState<Ledger | null>(null),
    [error, setError] = useState(""),
    [refresh, setRefresh] = useState(0);
  const [id, setId] = useState(""),
    [busy, setBusy] = useState(false),
    [selectionError, setSelectionError] = useState("");
  const [query, setQuery] = useState(initialFilters?.query ?? ""),
    [kind, setKind] = useState("all"),
    [status, setStatus] = useState(initialFilters?.status ?? "all"),
    [period, setPeriod] = useState(initialFilters?.period ?? "all"),
    [through, setThrough] = useState(initialFilters?.through),
    [page, setPage] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const filterId = useId();
  const activeFilters = [kind, status, period].filter(value => value !== "all").length;
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setData(null);
    fetch(api, { cache: "no-store", signal: controller.signal })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok)
          throw Error(body.error?.message || "Falha ao carregar o financeiro.");
        if (!controller.signal.aborted) setData(body);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [refresh, version]);
  async function select(item: string, remove: boolean) {
    if (!data) return;
    setBusy(true);
    setSelectionError("");
    try {
      const res = await fetch(api, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: item.trim(),
          remove,
          environment: data.environment,
        }),
      });
      if (!res.ok)
        throw Error(
          (await res.json()).error?.message || "Falha ao atualizar o vínculo.",
        );
      setId("");
      setRefresh((v) => v + 1);
    } catch (e) {
      setSelectionError(e instanceof Error ? e.message : "Falha ao salvar.");
    } finally {
      setBusy(false);
    }
  }
  if (error)
    return (
      <p role="alert">
        {error} <Link href="/settings/modules/asaas">Configurar Asaas</Link>
      </p>
    );
  if (!data) return <p role="status">Carregando cobranças…</p>;
  const term = query.trim().toLocaleLowerCase("pt-BR");
  const scope = data.rows.filter(
    (r) =>
      (kind === "all" || kind === r.kind) &&
      withinDuePeriod(r.due, data.today, period) &&
      (!through || r.due <= through) &&
      [r.title, r.name, r.id, r.origin]
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(term),
  );
  const rows = scope.filter((r) =>
    status === "all" || r.state === status || (status === "pendentes" && (r.state === "open" || r.state === "overdue")),
  );
  const total = (...states: string[]) =>
    formatBRL(
      scope.reduce(
        (sum, r) => sum + (states.includes(r.state) ? r.cents : 0),
        0,
      ),
    );
  const next = scope.find((r) => r.state === "open" && r.due >= data.today);
  const pages = Math.max(1, Math.ceil(rows.length / 25)),
    current = Math.min(page, pages - 1);
  return (
    <>
      {data.failures.length > 0 && (
        <p role="alert">
          Dados parciais. O Asaas não retornou {data.failures.length}{" "}
          vínculo(s). Atualize para consultar novamente.
        </p>
      )}
      <p className="text-xs text-text-2">Os totais consideram a busca, o tipo e o período. O filtro de situação altera apenas a lista.</p>
      <MetricGrid>
        {[
          { icon: ReceiptText, label: "Total cobrado", value: total("open", "overdue", "received", "confirmed"), tone: "total" },
          { icon: CircleDollarSign, label: "Recebido", value: total("received"), tone: "received" },
          { icon: CalendarDays, label: "A receber", value: total("open", "overdue"), tone: "open" },
          { icon: Clock3, label: "Em atraso", value: total("overdue"), tone: "overdue" },
        ].map(({ icon: Icon, label, value, tone }) => (
          <Metric key={label} icon={Icon} label={label} value={value}
            tone={tone === "overdue" ? "danger" : tone === "open" ? "blue" : tone === "received" ? "teal" : undefined} />
        ))}
      </MetricGrid>
      <section className={styles.list} aria-label="Cobranças por vencimento">
        <div className={styles.ledgerMeta}>
          <span>{data.simulated ? "Simulador local" : data.environment === "production" ? "Produção" : "Ambiente de teste"}</span>
          <small>A compensar <strong>{total("confirmed")}</strong></small>
          {next && <small>Próximo vencimento <strong>{date(next.due)}</strong></small>}
        </div>
        <header className={styles.toolbar + " " + styles.ledgerHeading}>
          <div className={styles.directoryHeading}>
            <h2>Cobranças</h2>
            <span aria-live="polite">{rows.length}</span>
          </div>
          <div className={styles.financeFilters}>
            <label className={styles.search}>
              <Search size={15} />
              <input
                aria-label="Buscar cobranças"
                placeholder="Buscar cobranças"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            <Button type="button" variant="outline" size="sm" className={styles.filterToggle}
              aria-expanded={showFilters} aria-controls={filterId} onClick={() => setShowFilters(open => !open)}>
              <SlidersHorizontal size={15} aria-hidden />
              Filtros{activeFilters > 0 && ` (${activeFilters})`}
            </Button>
            <div className={styles.filterOptions} id={filterId} data-open={showFilters}>
              <select
                aria-label="Tipo de cobrança"
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value);
                  setPage(0);
                }}
              >
                <option value="all">Todos os tipos</option>
                <option>Avulsa</option>
                <option>Recorrente</option>
              </select>
              <select
                aria-label="Situação da cobrança"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(0);
                }}
              >
                <option value="all">Todas as situações</option>
                <option value="pendentes">Em aberto ou em atraso</option>
                {Object.entries(financeStates).map(([v, t]) => (
                  <option key={v} value={v}>
                    {t}
                  </option>
                ))}
              </select>
              <select
                aria-label="Período de vencimento"
                value={period}
                onChange={(e) => {
                  setPeriod(e.target.value);
                  setPage(0);
                }}
              >
                <option value="all">Todos os vencimentos</option>
                <option value="today">Vencem hoje</option>
                {[7, 15, 30].map((n) => (
                  <option key={n} value={n}>
                    Próximos {n} dias
                  </option>
                ))}
              </select>
            </div>
          </div>
        </header>
        {through && (
          <div className="mb-3 flex items-center gap-2 text-sm text-text-2">
            Vencimentos até {date(through)}
            <Button variant="outline" size="sm" onClick={() => { setThrough(undefined); setPage(0); }}>
              Limpar data limite
            </Button>
          </div>
        )}
        <div className={styles.chargeGrid}>
          {rows.slice(current * 25, current * 25 + 25).map((r) => (
            <article key={r.id} className={styles.chargeCard} data-state={r.state}>
              <header>
                <span className={styles.chargeIcon}><ReceiptText size={18} aria-hidden /></span>
                <div><h3>{r.title}</h3><small>{r.name}</small></div>
              </header>
              <dl className={styles.chargeFacts}>
                <div><dt>Valor</dt><dd>{formatBRL(r.cents)}</dd></div>
                <div><dt>Vencimento</dt><dd>{date(r.due)}</dd></div>
                <div><dt>Origem</dt><dd>{r.kind} · {r.origin}</dd></div>
              </dl>
              <span className={r.state === "received" ? styles.active : styles.status}>{financeStates[r.state]}</span>
              {(r.invoice || r.subscription || r.lead) && (
                <footer className={styles.financeLinks}>
                  {r.invoice && <a className={buttonVariants({ size: "sm" })} href={r.invoice} target="_blank" rel="noreferrer"><ReceiptText size={15} aria-hidden /> Abrir fatura <ArrowUpRight size={14} aria-hidden /></a>}
                  {r.subscription ? (
                    <Button type="button" variant="outline" size="sm" onClick={() => openSubscription(r.subscription!)}>Ver assinatura</Button>
                  ) : r.lead && <Link className={buttonVariants({ variant: "outline", size: "sm" })} href={"/pipeline/" + encodeURIComponent(r.lead) + "/cobrancas"}><BriefcaseBusiness size={15} aria-hidden /> Ver oferta</Link>}
                </footer>
              )}
            </article>
          ))}
        </div>
        {!rows.length && (
          <p className={styles.empty}>
            Nenhuma cobrança para os filtros selecionados.
          </p>
        )}
        <div className={styles.toolbar + " " + styles.ledgerPagination}>
          <small>
            {rows.length} {rows.length === 1 ? "cobrança" : "cobranças"}
          </small>
          <div className={styles.filters}>
            <PageControls page={current+1} pages={pages}
              previous={<button disabled={!current} onClick={() => setPage(current - 1)}><PageLeft aria-hidden/><span>Anterior</span></button>}
              next={<button
              disabled={current + 1 >= pages}
              onClick={() => setPage(current + 1)}
            ><span>Próxima</span><PageRight aria-hidden/></button>} />
          </div>
        </div>
      </section>
      <details className={styles.financeSelection}>
        <summary><Link2 size={17} aria-hidden /> Vincular serviços ou cobranças do Asaas <ChevronDown size={16} aria-hidden /></summary>
        <p>
          As cobranças do CRM entram automaticamente. Para acompanhar uma
          assinatura ou cobrança criada no Asaas, informe o identificador dela.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void select(id, false);
          }}
        >
          <input
            required
            aria-label="Identificador no Asaas"
            pattern="(sub|pay)_[a-zA-Z0-9_\-]+"
            placeholder="sub_… ou pay_…"
            value={id}
            onChange={(e) => setId(e.target.value)}
          />
          <button disabled={busy}>Vincular</button>
        </form>
        {selectionError && <p role="alert">{selectionError}</p>}
        {data.choices.map((c) => (
          <div key={c.id}>
            <span>
              {c.title} · {c.id}
            </span>
            <button disabled={busy} onClick={() => void select(c.id, true)}>
              Desvincular do painel
            </button>
          </div>
        ))}
      </details>
    </>
  );
}
