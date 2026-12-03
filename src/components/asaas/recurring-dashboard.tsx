"use client";
import {
  ArrowUpRight,
  CalendarDays,
  ChevronDown,
  CircleDollarSign,
  CreditCard,
  Layers3,
  ReceiptText,
  RefreshCw,
  Search,
  UsersRound,
} from "lucide-react";
import styles from "./recurring-dashboard.module.css";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cycles } from "@/lib/recurring-billing";
import { formatBRL, invoiceHref } from "@/server/asaas/types";
import type { dashboard, invoices } from "@/server/asaas/subscriptions";
import { Button } from "@/components/ui/button";
type Overview = Awaited<ReturnType<typeof dashboard>>;
type Payments = Awaited<ReturnType<typeof invoices>>;
const api = "/api/asaas/recorrencias";
async function load<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...options });
  const data = await res.json();
  if (!res.ok)
    throw Error(data.error?.message || "Falha ao consultar o Asaas.");
  return data;
}
const labels: Record<string, string> = {
  ACTIVE: "Ativa",
  INACTIVE: "Inativa",
  EXPIRED: "Expirada",
  PENDING: "Pendente",
  RECEIVED: "Recebida",
  CONFIRMED: "Confirmada",
  OVERDUE: "Vencida",
  REFUNDED: "Estornada",
  RECEIVED_IN_CASH: "Recebida em dinheiro",
  DUNNING_REQUESTED: "Em cobrança",
  DUNNING_RECEIVED: "Recuperada",
  AWAITING_RISK_ANALYSIS: "Em análise",
};
function date(s?: string | null) {
  return s ? s.split("-").reverse().join("/") : "—";
}
function InvoiceList({
  id,
  env,
  simulated,
}: {
  id: string;
  env: string;
  simulated: boolean;
}) {
  const [offset, setOffset] = useState(0),
    [data, setData] = useState<Payments | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const a = new AbortController();
    setData(null);
    setError("");
    load<Payments>(
      api +
        "?" +
        new URLSearchParams({ id, environment: env, offset: String(offset) }),
      { signal: a.signal },
    )
      .then(setData)
      .catch((e) => {
        if (!a.signal.aborted) setError(e.message);
      });
    return () => a.abort();
  }, [id, env, offset]);
  return (
    <div className="mt-3 space-y-2 border-t pt-3">
      {error ||
        (!data
          ? "Carregando faturas…"
          : !data.data.length
            ? "Ainda não há faturas geradas."
            : data.data.map((f) => {
                const href = invoiceHref(f.invoiceUrl, simulated);
                return (
                  <div
                    className="flex flex-wrap gap-x-4 border-b py-2"
                    key={f.id}
                  >
                    <strong>{formatBRL(Math.round(f.value * 100))}</strong>
                    <span>Vencimento {date(f.dueDate)}</span>
                    <span>{labels[f.status] || f.status}</span>
                    {href && (
                      <a
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        className="text-brand-text underline"
                      >
                        Abrir fatura
                      </a>
                    )}
                  </div>
                );
              }))}
      {offset > 0 && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setOffset(offset - 20)}
        >
          Anterior
        </Button>
      )}{" "}
      {data?.hasMore && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setOffset(offset + 20)}
        >
          Próxima
        </Button>
      )}
    </div>
  );
}
export function RecurringDashboard() {
  const [data, setData] = useState<Overview | null>(null),
    [version, setVersion] = useState(0),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(0),
    [expanded, setExpanded] = useState(""),
    [status, setStatus] = useState("all");
  useEffect(() => {
    const a = new AbortController();
    setLoading(true);
    setError("");
    load<Overview>(api, { signal: a.signal })
      .then((d) => {
        setData(d);
        setPage(0);
      })
      .catch((e) => {
        if (!a.signal.aborted) {
          setData(null);
          setError(e.message);
        }
      })
      .finally(() => {
        if (!a.signal.aborted) setLoading(false);
      });
    return () => a.abort();
  }, [version]);
  const isActive = (row: Overview["rows"][number]) =>
    !row.deleted && row.status === "ACTIVE";
  const subscriptions = data?.rows ?? [];
  const filtered = subscriptions.filter((row) => {
    const matches =
      status === "all" ||
      (status === "active" ? isActive(row) : !isActive(row));
    return (
      matches &&
      [row.name, row.description, row.id]
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(query.trim().toLocaleLowerCase("pt-BR"))
    );
  });
  const rows = filtered.sort(
    (a, b) =>
      Number(isActive(b)) - Number(isActive(a)) ||
      (isActive(a)
        ? (a.nextDueDate || "9999").localeCompare(b.nextDueDate || "9999")
        : 0),
  );
  return (
    <main className={styles.page}>
      <div className={styles.content}>
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-semibold">Recorrências</h1>
            <p className="text-sm text-text-2">
              Assinaturas da conta Asaas{" "}
              {data &&
                (data.simulated
                  ? "· Simulador local"
                  : data.environment === "sandbox"
                    ? "· Ambiente de teste"
                    : "· Produção")}
            </p>
          </div>
          <Button
            variant="outline"
            disabled={loading}
            onClick={() => setVersion((v) => v + 1)}
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />{" "}
            Atualizar
          </Button>
        </header>
        {error && (
          <p role="alert">
            {error}{" "}
            <Link className="underline" href="/settings/modules/asaas">
              Configurações do Asaas
            </Link>
          </p>
        )}
        {loading && <p role="status">Consultando assinaturas…</p>}
        {data && (
          <>
            <div className={styles.metrics}>
              {[
                {
                  label: "Receita mensal (MRR)",
                  value: formatBRL(data.metrics.mrr),
                  icon: CircleDollarSign,
                },
                {
                  label: "Receita anualizada (ARR)",
                  value: formatBRL(data.metrics.arr),
                  icon: CalendarDays,
                },
                {
                  label: "Assinaturas ativas",
                  value: data.metrics.active,
                  icon: Layers3,
                },
                {
                  label: "Clientes ativos",
                  value: data.metrics.customers,
                  icon: UsersRound,
                },
              ].map(({ label, value, icon: Icon }) => (
                <section key={label} className={styles.metric}>
                  <div>
                    <Icon size={17} aria-hidden />
                    <span>{label}</span>
                  </div>
                  <strong>{value}</strong>
                </section>
              ))}
            </div>
            {data.pending.map((r) => (
              <div className="rounded-lg border p-3" key={r.id}>
                Aguardando confirmação · {r.name} · {r.title}{" "}
                <button
                  className="text-brand-text underline"
                  onClick={async () => {
                    try {
                      await load(api, {
                        method: "POST",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({
                          action: "consultar",
                          environment: data.environment,
                          id: r.id,
                        }),
                      });
                      setVersion((v) => v + 1);
                    } catch (e) {
                      setError(
                        e instanceof Error ? e.message : "Falha na consulta.",
                      );
                    }
                  }}
                >
                  Consultar solicitação
                </button>
              </div>
            ))}
            <section className={styles.list} aria-label="Assinaturas">
              <div className={styles.toolbar}>
                <h2>Assinaturas</h2>
                <label className={styles.search}>
                  <Search size={16} aria-hidden />
                  <input
                    aria-label="Buscar assinatura"
                    placeholder="Buscar cliente ou serviço"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(0);
                    }}
                  />
                </label>
              </div>
              <div
                className={styles.filters}
                role="group"
                aria-label="Situação da assinatura"
              >
                {[
                  { key: "all", label: "Todas", count: subscriptions.length },
                  {
                    key: "active",
                    label: "Ativas",
                    count: data.metrics.active,
                  },
                  {
                    key: "inactive",
                    label: "Sem recorrência ativa",
                    count: subscriptions.length - data.metrics.active,
                  },
                ].map((f) => (
                  <button
                    key={f.key}
                    aria-pressed={status === f.key}
                    onClick={() => {
                      setStatus(f.key);
                      setPage(0);
                    }}
                  >
                    {f.label}
                    <span>{f.count}</span>
                  </button>
                ))}
              </div>
              {!rows.length ? (
                <div className={styles.empty}>
                  <ReceiptText aria-hidden size={24} />
                  <strong>
                    {subscriptions.length
                      ? "Nenhuma assinatura corresponde aos filtros."
                      : "Nenhuma assinatura cadastrada."}
                  </strong>
                  {subscriptions.length > 0 ? (
                    <button
                      className="text-brand-text underline"
                      onClick={() => {
                        setQuery("");
                        setStatus("all");
                        setPage(0);
                      }}
                    >
                      Limpar filtros
                    </button>
                  ) : (
                    <span>
                      Crie uma assinatura pelas cobranças de uma oferta.
                    </span>
                  )}
                </div>
              ) : (
                <div className={styles.columns} aria-hidden="true">
                  <span>Serviço e cliente</span>
                  <span>Situação</span>
                  <span>Valor por ciclo</span>
                  <span>Próximo vencimento</span>
                  <span>Faturas</span>
                </div>
              )}
              {rows.slice(page * 20, page * 20 + 20).map((r) => (
                <article className={styles.record} key={r.id}>
                  <div className={styles.row}>
                    <div className={styles.identity}>
                      <div
                        className={
                          isActive(r) ? styles.iconActive : styles.icon
                        }
                      >
                        <CreditCard aria-hidden size={17} />
                      </div>
                      <div>
                        <h3>{r.description || "Assinatura"}</h3>
                        <span>{r.name}</span>
                      </div>
                    </div>
                    <span
                      className={isActive(r) ? styles.active : styles.status}
                    >
                      {r.deleted ? "Encerrada" : labels[r.status] || r.status}
                    </span>
                    <div className={styles.value}>
                      <strong>{formatBRL(Math.round(r.value * 100))}</strong>
                      <small>{cycles[r.cycle]}</small>
                    </div>
                    <div className={styles.due}>
                      <small>Próximo vencimento</small>
                      {isActive(r) ? date(r.nextDueDate) : "—"}
                    </div>
                    <button
                      className={styles.invoices}
                      aria-expanded={expanded === r.id}
                      aria-controls={"faturas-" + r.id}
                      onClick={() => setExpanded(expanded === r.id ? "" : r.id)}
                    >
                      <span>
                        {expanded === r.id ? "Fechar faturas" : "Ver faturas"}
                      </span>
                      <ChevronDown size={14} aria-hidden />
                    </button>
                  </div>
                  {expanded === r.id && (
                    <div id={"faturas-" + r.id} className={styles.details}>
                      <div className="flex flex-wrap items-center gap-4">
                        <strong className="mr-auto flex items-center gap-2">
                          <ReceiptText aria-hidden size={16} /> Faturas da
                          assinatura
                        </strong>
                        {r.lead && !r.deleted && (
                          <button
                            onClick={async () => {
                              if (
                                !window.confirm(
                                  "Encerrar " +
                                    (r.description || "assinatura") +
                                    "? O Asaas também excluirá as faturas pendentes e vencidas desta assinatura.",
                                )
                              )
                                return;
                              try {
                                await load(api, {
                                  method: "POST",
                                  headers: {
                                    "content-type": "application/json",
                                  },
                                  body: JSON.stringify({
                                    action: "encerrar",
                                    id: r.id,
                                    environment: data.environment,
                                  }),
                                });
                                setVersion((v) => v + 1);
                              } catch (e) {
                                setError(
                                  e instanceof Error
                                    ? e.message
                                    : "Falha ao encerrar.",
                                );
                              }
                            }}
                          >
                            Encerrar assinatura
                          </button>
                        )}
                        {r.lead && (
                          <Link
                            href={
                              "/pipeline?oferta=" + encodeURIComponent(r.lead)
                            }
                          >
                            Abrir oferta{" "}
                            <ArrowUpRight
                              className="inline"
                              size={13}
                              aria-hidden
                            />
                          </Link>
                        )}
                      </div>
                      <InvoiceList
                        key={version}
                        id={r.id}
                        env={data.environment}
                        simulated={data.simulated}
                      />
                    </div>
                  )}
                </article>
              ))}
              {rows.length > 20 && (
                <div className="flex items-center justify-end gap-3 border-t p-3 text-sm">
                  <Button disabled={!page} onClick={() => setPage(page - 1)}>
                    Anterior
                  </Button>
                  {page + 1} de {Math.ceil(rows.length / 20)}
                  <Button
                    disabled={(page + 1) * 20 >= rows.length}
                    onClick={() => setPage(page + 1)}
                  >
                    Próxima
                  </Button>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}
