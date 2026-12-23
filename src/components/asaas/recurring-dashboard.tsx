"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { Metric, MetricGrid } from "@/components/ui/metric";
import {
  ArrowUpRight,
  Send,
  Bell,
  MessageCircle,
  Repeat2,
  CalendarDays,
  ChevronDown,
  CircleDollarSign,
  CreditCard,
  Layers3,
  ReceiptText,
  RefreshCw,
  Search,
  UsersRound,
  CircleOff,
} from "lucide-react";
import { FinanceLedger, type LedgerFilters } from "./finance-ledger";
import styles from "./recurring-dashboard.module.css";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cycles } from "@/lib/recurring-billing";
import { formatBRL, invoiceHref } from "@/server/asaas/types";
import type { dashboard, invoices } from "@/server/asaas/subscriptions";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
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
const deliveryLabels: Record<string, string> = {
  pending: "Reenvio na fila",
  sending: "Enviando pelo WhatsApp",
  sent: "Enviado pelo WhatsApp",
  failed: "Falha no envio. Confira a conversa.",
  uncertain: "Envio sem confirmação. Confira a conversa antes de repetir.",
};
type Recipient = { id: string; name: string; phone: string };
type DeliveryOptions = {
  payer: { id: string; name: string; phone: string | null };
  linkedContact: Recipient | null;
  senders: { id: string; name: string; provider: string }[];
};
function ResendInvoice({
  id,
  payment,
  env,
  status,
  updated,
}: {
  id: string;
  payment: string;
  env: string;
  status?: string;
  updated: () => void;
}) {
  const [options, setOptions] = useState<DeliveryOptions | null>(null);
  const [mode, setMode] = useState<"asaas" | "crm">("asaas");
  const [contact, setContact] = useState<Recipient | null>(null);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Recipient[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [sender, setSender] = useState("");
  const [attempt, setAttempt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const post = (extra: Record<string, unknown>) =>
    load<DeliveryOptions>(api, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "reenviar",
        id,
        payment,
        environment: env,
        ...extra,
      }),
    });
  async function preview(target?: Recipient | null, initial = false) {
    setBusy(true);
    setError("");
    setSender("");
    if (!initial && !target) {
      setMode("asaas");
      setContact(null);
    }
    setOptions((previous) => (previous ? { ...previous, senders: [] } : null));
    try {
      let next = await post(
        target ? { contactId: target.id } : initial ? {} : { source: "asaas" },
      );
      if (initial && next.linkedContact) {
        target = next.linkedContact;
        next = await post({ contactId: target.id });
      }
      setOptions(next);
      setContact(target ?? null);
      setMode(target || !next.payer.phone ? "crm" : "asaas");
      setSender(next.senders.length === 1 ? next.senders[0]!.id : "");
      setAttempt(crypto.randomUUID());
      setQuery("");
      setMatches([]);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Falha ao consultar o pagador.",
      );
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    setSearchError("");
    setMatches([]);
    setSearching(false);
    if (!options || mode !== "crm" || contact || query.trim().length < 2)
      return;
    const a = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      load<{ contacts: Recipient[] }>(
        api + "?" + new URLSearchParams({ contactSearch: query.trim() }),
        { signal: a.signal },
      )
        .then(({ contacts }) => {
          if (!a.signal.aborted) setMatches(contacts);
        })
        .catch((e) => {
          if (!a.signal.aborted) setSearchError(e.message);
        })
        .finally(() => {
          if (!a.signal.aborted) setSearching(false);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      a.abort();
    };
  }, [query, mode, contact, options]);
  const recipient = mode === "crm" ? contact : options?.payer;
  async function confirm() {
    if (!recipient?.phone || !sender || !attempt) return;
    setBusy(true);
    setError("");
    try {
      await post({
        delivery: {
          sender,
          ...(mode === "asaas" ? { source: "asaas" } : {}),
          attempt,
          phone: recipient.phone,
          ...(mode === "crm" && contact ? { contactId: contact.id } : {}),
        },
      });
      setOptions(null);
      updated();
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Falha ao solicitar o reenvio.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.delivery}>
      {status && (
        <small role="status">{deliveryLabels[status] || status}</small>
      )}
      {!options ? (
        <Button
          variant="outline"
          size="sm"
          disabled={busy || status === "pending" || status === "sending"}
          onClick={() => void preview(null, true)}
        >
          <Send size={14} aria-hidden />
          Reenviar pelo WhatsApp
        </Button>
      ) : (
        <section
          className={styles.deliveryPanel}
          aria-label="Reenvio pelo WhatsApp"
        >
          <div className={styles.deliveryTitle}>
            <MessageCircle size={18} aria-hidden />
            <strong>Reenviar pelo WhatsApp</strong>
          </div>
          <fieldset disabled={busy}>
            <legend>Destinatário da fatura</legend>
            <div className={styles.destinations}>
              <label data-active={mode === "asaas"}>
                <input
                  type="radio"
                  name={"dest-" + payment}
                  checked={mode === "asaas"}
                  disabled={!options.payer.phone}
                  onChange={() => void preview(null)}
                />
                <span>
                  <strong>Telefone do Asaas</strong>
                  <small>
                    {options.payer.phone || "Sem telefone cadastrado"}
                  </small>
                </span>
              </label>
              <label data-active={mode === "crm"}>
                <input
                  type="radio"
                  name={"dest-" + payment}
                  checked={mode === "crm"}
                  onChange={() => {
                    setMode("crm");
                    setContact(null);
                    setSender("");
                    setError("");
                    setQuery("");
                  }}
                />
                <span>
                  <strong>Contato do CRM</strong>
                  <small>
                    {options.linkedContact?.name || "Vincular um contato"}
                  </small>
                </span>
              </label>
            </div>
            {mode === "crm" &&
              (contact ? (
                <div className={styles.chosen}>
                  <span>
                    <strong>{contact.name}</strong> · {contact.phone}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setContact(null);
                      setSender("");
                      setQuery("");
                      setError("");
                    }}
                  >
                    Trocar contato
                  </button>
                </div>
              ) : (
                <div className={styles.lookup}>
                  <label>
                    Buscar contato
                    <input
                      value={query}
                      placeholder="Nome ou telefone"
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  {query.trim().length >= 2 && (
                    <div className={styles.matches}>
                      {searching ? (
                        <small role="status">Buscando contatos…</small>
                      ) : searchError ? (
                        <small role="alert">{searchError}</small>
                      ) : matches.length ? (
                        matches.map((c) => (
                          <button key={c.id} onClick={() => void preview(c)}>
                            <strong>{c.name}</strong>
                            <span>{c.phone}</span>
                          </button>
                        ))
                      ) : (
                        <small>Nenhum contato encontrado.</small>
                      )}
                    </div>
                  )}
                </div>
              ))}
            {recipient?.phone && (
              <>
                <label className={styles.sender}>
                  Conexão de WhatsApp
                  <select
                    value={sender}
                    onChange={(e) => {
                      setSender(e.target.value);
                      setAttempt(crypto.randomUUID());
                      setError("");
                    }}
                  >
                    <option value="">Selecione a conexão</option>
                    {options.senders.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </label>
                {!options.senders.length && (
                  <small role="status">
                    Nenhuma conexão disponível para este número.
                  </small>
                )}
                <p className={styles.review}>
                  Enviar a fatura para{" "}
                  <strong>
                    {recipient.name} · {recipient.phone}
                  </strong>
                  .{" "}
                  {mode === "asaas" &&
                    options.linkedContact &&
                    "O telefone do Asaas será usado apenas neste envio. O contato vinculado continua sendo " +
                      options.linkedContact.name +
                      "."}
                  {mode === "crm" &&
                    options.linkedContact?.id !== contact?.id &&
                    "Ao confirmar, esse contato será vinculado ao pagador."}
                </p>
              </>
            )}
          </fieldset>
          <div className={styles.deliveryActions}>
            <Button
              size="sm"
              disabled={busy || !recipient?.phone || !sender}
              onClick={() => void confirm()}
            >
              Confirmar reenvio
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setOptions(null);
                setError("");
              }}
            >
              Cancelar
            </Button>
          </div>
        </section>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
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
    [version, refresh] = useState(0),
    [data, setData] = useState<Payments | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    const a = new AbortController();
    if (!version) setData(null);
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
  }, [id, env, offset, version]);
  useEffect(() => {
    if (
      !data?.data.some(
        (f) => f.delivery === "pending" || f.delivery === "sending",
      )
    )
      return;
    const timer = setTimeout(() => refresh((v) => v + 1), 3500);
    return () => clearTimeout(timer);
  }, [data]);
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
                  <div className={styles.invoice} key={f.id}>
                    <strong>{formatBRL(Math.round(f.value * 100))}</strong>
                    <span className={styles.invoiceDue}>
                      Vencimento {date(f.dueDate)}
                    </span>
                    <span
                      className={styles.invoiceStatus}
                      data-overdue={f.status === "OVERDUE"}
                    >
                      {labels[f.status] || f.status}
                    </span>
                    {href && (
                      <a
                        href={href}
                        target="_blank"
                        rel="noreferrer"
                        className={styles.invoiceLink}
                      >
                        Abrir fatura <ArrowUpRight size={14} aria-hidden />
                      </a>
                    )}
                    {href &&
                      (env === "production" || simulated) &&
                      ["PENDING", "OVERDUE"].includes(f.status) && (
                        <ResendInvoice
                          key={f.id}
                          id={id}
                          payment={f.id}
                          env={env}
                          status={f.delivery}
                          updated={() => refresh((v) => v + 1)}
                        />
                      )}
                  </div>
                );
              }))}
      <PageControls page={offset / 20 + 1}
        previous={offset > 0 && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setOffset(offset - 20)}
        ><PageLeft aria-hidden/><span>Anterior</span></Button>
      )}
        next={data?.hasMore && (
        <Button
          size="sm"
          variant="outline"
          onClick={() => setOffset(offset + 20)}
        ><span>Próxima</span><PageRight aria-hidden/></Button>
      )} />
    </div>
  );
}
export function RecurringDashboard({
  initialSubscriptions = false,
  food = false,
  ledgerFilters,
}: {
  initialSubscriptions?: boolean;
  food?: boolean;
  ledgerFilters?: LedgerFilters;
}) {
  const [tab, setTab] = useState(
    initialSubscriptions ? "Assinaturas" : "Cobranças",
  );
  const [data, setData] = useState<Overview | null>(null),
    [version, setVersion] = useState(0),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [query, setQuery] = useState(""),
    [page, setPage] = useState(0),
    [expanded, setExpanded] = useState(""),
    [status, setStatus] = useState("all"),
    [ending, setEnding] = useState<Overview["rows"][number] | null>(null),
    [endingBusy, setEndingBusy] = useState(false),
    [endingError, setEndingError] = useState("");
  async function endSubscription() {
    if (!ending || !data || endingBusy) return;
    setEndingBusy(true);
    setEndingError("");
    try {
      await load(api, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "encerrar", id: ending.id, environment: data.environment }),
      });
      setEnding(null);
      setVersion((v) => v + 1);
    } catch (err) {
      setEndingError(err instanceof Error ? err.message : "Falha ao encerrar.");
    } finally {
      setEndingBusy(false);
    }
  }
  useEffect(() => {
    if (tab !== "Assinaturas") return;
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
  }, [version, tab]);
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
        <div className={`${styles.workspaceBar} wp-workbar`}>
          <header className={`${styles.hero} crm-brand-band crm-light-heading`}>
            <span className={`${styles.heroIcon} crm-band-icon`} aria-hidden>
              <Repeat2 size={20} />
            </span>
            <div className={styles.heroIdentity}>
              <h1>Financeiro</h1>
              <p className="crm-band-muted">
                Cobranças e assinaturas acompanhadas pelo CRM{" "}
                {tab === "Assinaturas" &&
                  data &&
                  (data.simulated
                    ? "· Simulador local"
                    : data.environment === "sandbox"
                      ? "· Ambiente de teste"
                      : "· Produção")}
              </p>
            </div>
            <div className={`${styles.heroActions} crm-band-actions`}>
              {food&&<Link className="crm-band-button" href="/cardapios?guia=resultados">Pedidos do cardápio</Link>}
              <Link className="crm-band-button" href="/settings/modules/asaas#lembretes">
                <Bell size={15} aria-hidden />
                Configurar lembretes
              </Link>
              <Button
                variant="outline"
                disabled={tab === "Assinaturas" && loading}
                onClick={() => setVersion((v) => v + 1)}
              >
                <RefreshCw size={15} className={loading ? "animate-spin" : ""} />{" "}
                Atualizar
              </Button>
            </div>
          </header>
          <nav className={styles.filters} aria-label="Visões do financeiro">
            {[{ label: "Cobranças", icon: ReceiptText }, { label: "Assinaturas", icon: Repeat2 }].map(({ label, icon: Icon }) => (
              <button key={label} aria-pressed={tab === label} onClick={() => setTab(label)}>
                <Icon size={16} aria-hidden /> {label}
              </button>
            ))}
          </nav>
        </div>
        {tab === "Cobranças" && (
          <FinanceLedger
            key={JSON.stringify(ledgerFilters)}
            initialFilters={ledgerFilters}
            version={version}
            openSubscription={(id) => {
              setExpanded(id);
              setQuery(id);
              setStatus("all");
              setPage(0);
              setTab("Assinaturas");
            }}
          />
        )}
        {tab === "Assinaturas" && error && (
          <p role="alert">
            {error}{" "}
            <Link className="underline" href="/settings/modules/asaas">
              Configurações do Asaas
            </Link>
          </p>
        )}
        {tab === "Assinaturas" && loading && (
          <p role="status">Consultando assinaturas…</p>
        )}
        {tab === "Assinaturas" && data && (
          <>
            <MetricGrid>
              {[
                {
                  label: "Receita mensal (MRR)",
                  value: formatBRL(data.metrics.mrr),
                  icon: CircleDollarSign,
                },
                {
                  label: "Receita anualizada (ARR)",
                  tone: "forecast",
                  value: formatBRL(data.metrics.arr),
                  icon: CalendarDays,
                },
                {
                  label: "Assinaturas ativas",
                  tone: "received",
                  value: data.metrics.active,
                  icon: Layers3,
                },
                {
                  label: "Clientes ativos",
                  tone: "open",
                  value: data.metrics.customers,
                  icon: UsersRound,
                },
              ].map(({ label, value, tone, icon: Icon }) => (
                <Metric key={label} icon={Icon} label={label} value={value}
                  tone={tone === "overdue" ? "danger" : tone === "open" ? "blue" : tone === "received" ? "teal" : undefined} />
              ))}
            </MetricGrid>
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
            <section className={styles.list + " " + styles.subscriptions} aria-label="Assinaturas">
              <div className={styles.toolbar}>
                <div className={styles.directoryHeading}>
                  <Layers3 size={20} aria-hidden />
                  <h2>Assinaturas</h2>
                  <span>{subscriptions.length}</span>
                </div>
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
                <article
                  className={styles.record}
                  data-open={expanded === r.id}
                  key={r.id}
                >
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
                        <span>
                          {r.name?.startsWith("cus_")
                            ? "Cliente Asaas · " + r.name
                            : r.name}
                        </span>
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
                      <div className={styles.invoiceHeading}>
                        <strong className="mr-auto flex items-center gap-2">
                          <ReceiptText aria-hidden size={16} /> Faturas da
                          assinatura
                        </strong>
                        {r.lead && !r.deleted && (
                          <Button type="button" size="sm" variant="outline"
                            onClick={() => { setEndingError(""); setEnding(r); }}>
                            <CircleOff size={14} aria-hidden /> Encerrar assinatura
                          </Button>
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
                  <PageControls page={page + 1} pages={Math.ceil(rows.length / 20)}
                    previous={<Button disabled={!page} onClick={() => setPage(page - 1)}><PageLeft aria-hidden/><span>Anterior</span></Button>}
                    next={<Button
                    disabled={(page + 1) * 20 >= rows.length}
                    onClick={() => setPage(page + 1)}
                  ><span>Próxima</span><PageRight aria-hidden/></Button>} />
                </div>
              )}
            </section>
          </>
        )}
        {ending && (
          <CrmDialog confirmation="danger" title="Encerrar assinatura?" description={ending.description || ending.name} icon={CircleOff}
            busy={endingBusy} onClose={() => setEnding(null)}
            footer={<>
              <Button variant="outline" disabled={endingBusy} onClick={() => setEnding(null)}>Voltar</Button>
              <Button variant="destructive" disabled={endingBusy} onClick={() => void endSubscription()}>{endingBusy ? "Encerrando…" : "Confirmar encerramento"}</Button>
            </>}
          >
            <p className="text-sm text-text-2">O Asaas também excluirá as faturas pendentes e vencidas desta assinatura.</p>
            {endingError && <p className="mt-3 text-sm text-danger-text" role="alert">{endingError}</p>}
          </CrmDialog>
        )}
      </div>
    </main>
  );
}
