"use client";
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
  const rows =
    data?.rows.filter(
      (r) =>
        (status === "all" ||
          (status === "active") === (r.status === "ACTIVE" && !r.deleted)) &&
        [r.name, r.description, r.id]
          .join(" ")
          .toLocaleLowerCase("pt-BR")
          .includes(query.trim().toLocaleLowerCase("pt-BR")),
    ) || [];
  return (
    <main className="h-full space-y-5 overflow-auto p-5 sm:p-7">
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
          Atualizar
        </Button>
      </header>
      {error && (
        <p role="alert">
          {error}{" "}
          <Link className="underline" href="/settings/asaas">
            Configurações do Asaas
          </Link>
        </p>
      )}
      {loading && <p role="status">Consultando assinaturas…</p>}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Receita mensal (MRR)", formatBRL(data.metrics.mrr)],
              ["Receita anualizada (ARR)", formatBRL(data.metrics.arr)],
              ["Assinaturas ativas", data.metrics.active],
              ["Clientes ativos", data.metrics.customers],
            ].map(([label, value]) => (
              <section className="rounded-xl border p-4" key={label}>
                <p className="text-sm text-text-2">{label}</p>
                <strong className="text-xl">{value}</strong>
              </section>
            ))}
          </div>
          <p className="text-xs text-text-2">
            Projeção pelo valor contratado das assinaturas ativas. O recebimento
            de cada fatura aparece nos detalhes.
          </p>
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
          <section className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <input
                aria-label="Buscar assinatura"
                placeholder="Buscar cliente ou serviço"
                className="rounded-lg border bg-background p-2"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
              />
              <select
                aria-label="Situação da assinatura"
                className="rounded-lg border bg-background p-2"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(0);
                }}
              >
                <option value="all">Todas as situações</option>
                <option value="active">Ativas</option>
                <option value="inactive">Inativas ou expiradas</option>
              </select>
            </div>
            {!rows.length && (
              <p>
                Nenhuma assinatura encontrada. Para criar uma, abra as cobranças
                de uma oferta.
              </p>
            )}
            {rows.slice(page * 20, page * 20 + 20).map((r) => (
              <article className="rounded-xl border p-4 text-sm" key={r.id}>
                <div className="flex flex-wrap justify-between gap-3">
                  <div>
                    <h2 className="font-semibold">
                      {r.description || "Assinatura"}
                    </h2>
                    <p>
                      {r.name} ·{" "}
                      {r.deleted ? "Encerrada" : labels[r.status] || r.status}
                    </p>
                  </div>
                  <div>
                    <strong>
                      {formatBRL(Math.round(r.value * 100))} · {cycles[r.cycle]}
                    </strong>
                    <p>Próximo vencimento · {date(r.nextDueDate)}</p>
                  </div>
                </div>
                <div className="mt-2 flex gap-4 text-brand-text">
                  <button
                    aria-expanded={expanded === r.id}
                    onClick={() => setExpanded(expanded === r.id ? "" : r.id)}
                  >
                    {expanded === r.id ? "Fechar faturas" : "Ver faturas"}
                  </button>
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
                            headers: { "content-type": "application/json" },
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
                      href={"/pipeline?oferta=" + encodeURIComponent(r.lead)}
                    >
                      Abrir oferta
                    </Link>
                  )}
                </div>
                {expanded === r.id && (
                  <InvoiceList
                    key={version}
                    id={r.id}
                    env={data.environment}
                    simulated={data.simulated}
                  />
                )}
              </article>
            ))}
            {rows.length > 20 && (
              <div className="flex items-center gap-3">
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
    </main>
  );
}
