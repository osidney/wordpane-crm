"use client";
import { PageControls } from "@/components/ui/page-controls";
import { ChevronLeft as PageLeft, ChevronRight as PageRight } from "lucide-react";
import { Metric, MetricGrid } from "@/components/ui/metric";
import {
  ArrowUpRight,
  Send,
  MessageCircle,
  Repeat2,
  CalendarDays,
  ChevronDown,
  CircleDollarSign,
  Plus,
  Unlink2,
  ArrowLeft,
  CloudDownload,
  Layers3,
  ReceiptText,
  Search,
  UsersRound,
  CircleOff,
} from "lucide-react";
import {
  FinanceLedger,
  FinanceLinks,
  StopTracking,
  type LedgerFilters,
  type Ledger,
} from "./finance-ledger";
import { FinanceHeader, type DashboardTab, type FinanceAccess } from "./finance-header";
import { FinanceOverview, FinanceMetrics } from "./finance-overview";
import { NewCharge } from "./finance-new-charge";
import { BillingReminders } from "./reminders";
import { useRouter } from "next/navigation";
import { initials } from "@/lib/utils";
import layout from "./finance.module.css";
import { SubscriptionImport } from "./subscription-import";
import styles from "./recurring-dashboard.module.css";
import Link from "next/link";
import { useEffect, useState } from "react";
import { cycles } from "@/lib/recurring-billing";
import { formatBRL, invoiceHref } from "@/server/asaas/types";
import type { dashboard, invoices } from "@/server/asaas/subscriptions";
import { Button, buttonVariants } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
type Overview = Awaited<ReturnType<typeof dashboard>>;
type Payments = Awaited<ReturnType<typeof invoices>>;
const api = "/api/asaas/recorrencias";
async function load<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: "no-store", ...options });
  const data = await res.json();
  if (!res.ok) throw Error(data.error?.message || "Falha ao consultar o Asaas.");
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
  canLinkContacts: boolean;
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
      let next = await post(target ? { contactId: target.id } : initial ? {} : { source: "asaas" });
      if (initial && next.canLinkContacts && next.linkedContact) {
        target = next.linkedContact;
        next = await post({ contactId: target.id });
      }
      setOptions(next);
      setContact(target ?? null);
      setMode(next.canLinkContacts && (target || !next.payer.phone) ? "crm" : "asaas");
      setSender(next.senders.length === 1 ? next.senders[0]!.id : "");
      setAttempt(crypto.randomUUID());
      setQuery("");
      setMatches([]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao consultar o pagador.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    setSearchError("");
    setMatches([]);
    setSearching(false);
    if (!options || mode !== "crm" || contact || query.trim().length < 2) return;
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
      setError(e instanceof Error ? e.message : "Falha ao solicitar o reenvio.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={styles.delivery}>
      {status && <small role="status">{deliveryLabels[status] || status}</small>}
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
        <section className={styles.deliveryPanel} aria-label="Reenvio pelo WhatsApp">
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
                  <small>{options.payer.phone || "Sem telefone cadastrado"}</small>
                </span>
              </label>
              {options.canLinkContacts && (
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
                    <small>{options.linkedContact?.name || "Vincular um contato"}</small>
                  </span>
                </label>
              )}
            </div>
            {!options.canLinkContacts && !options.payer.phone && (
              <p>
                Cadastre um telefone no Asaas ou peça a alguém com acesso de edição aos contatos
                para vincular o destinatário.
              </p>
            )}
            {options.canLinkContacts &&
              mode === "crm" &&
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
                  <small role="status">Nenhuma conexão disponível para este número.</small>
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
  canWrite,
}: {
  id: string;
  env: string;
  simulated: boolean;
  canWrite: boolean;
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
      api + "?" + new URLSearchParams({ id, environment: env, offset: String(offset) }),
      { signal: a.signal },
    )
      .then(setData)
      .catch((e) => {
        if (!a.signal.aborted) setError(e.message);
      });
    return () => a.abort();
  }, [id, env, offset, version]);
  useEffect(() => {
    if (!data?.data.some((f) => f.delivery === "pending" || f.delivery === "sending")) return;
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
                    <span className={styles.invoiceDue}>Vencimento {date(f.dueDate)}</span>
                    <span className={styles.invoiceStatus} data-overdue={f.status === "OVERDUE"}>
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
                    {canWrite &&
                      href &&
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
      <PageControls
        page={offset / 20 + 1}
        previous={
          offset > 0 && (
            <Button size="sm" variant="outline" onClick={() => setOffset(offset - 20)}>
              <PageLeft aria-hidden />
              <span>Anterior</span>
            </Button>
          )
        }
        next={
          data?.hasMore && (
            <Button size="sm" variant="outline" onClick={() => setOffset(offset + 20)}>
              <span>Próxima</span>
              <PageRight aria-hidden />
            </Button>
          )
        }
      />
    </div>
  );
}
type DashboardProps = Partial<FinanceAccess> & {
  initialTab?: DashboardTab;
  initialSubscriptions?: boolean;
  ledgerFilters?: LedgerFilters;
  initialDetail?: string;
  subscriptionId?: string;
  canCancel?: boolean;
};

export function RecurringDashboard({
  initialTab,
  initialSubscriptions,
  canWrite = false,
  canCancel = false,
  fiscal = false,
  inter = false,
  reminders = false,
  subscriptionId,
  ...props
}: DashboardProps) {
  const tab = initialTab ?? (initialSubscriptions ? "assinaturas" : "inicio");
  const access = { fiscal, inter, reminders, canWrite };
  const section =
    tab === "assinaturas" ? (
      <Subscriptions
        key={subscriptionId}
        {...access}
        subscriptionId={subscriptionId}
        canCancel={canCancel}
      />
    ) : tab === "lembretes" && reminders ? (
      <BillingReminders
        header={(actions) => <FinanceHeader active="lembretes" {...access} actions={actions} />}
      />
    ) : (
      <Charges {...access} {...props} tab={tab} />
    );
  return (
    <main className={styles.page}>
      <div className={styles.content}>{section}</div>
    </main>
  );
}

const envName = (d: Ledger | Overview) =>
  d.simulated ? "Simulador local" : d.environment === "sandbox" ? "Ambiente de teste" : "Produção";

type ChargeProps = FinanceAccess & {
  tab: DashboardTab;
  ledgerFilters?: LedgerFilters;
  initialDetail?: string;
};

function Charges({ tab, ledgerFilters, initialDetail, ...access }: ChargeProps) {
  const [data, setData] = useState<Ledger>();
  const [version, refresh] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const reload = () => refresh((n) => n + 1);
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setBusy(true);
    load<Ledger>("/api/asaas/financeiro", { signal: controller.signal })
      .then((ledger) => {
        if (!controller.signal.aborted) setData(ledger);
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setError(e.message);
          setData(undefined);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [version]);
  return (
    <>
      <FinanceHeader
        active={tab === "inicio" ? "inicio" : "cobrancas"}
        {...access}
        onRefresh={reload}
        refreshing={busy}
        environment={data && envName(data)}
        actions={
          tab === "vinculos" ? (
            <Link
              href="/recorrencias?aba=cobrancas"
              className={buttonVariants({ variant: "outline" })}
            >
              <ArrowLeft size={16} /> Voltar às cobranças
            </Link>
          ) : (
            access.canWrite && (
              <Button type="button" onClick={() => setCreating(true)}>
                <Plus size={16} aria-hidden />
                Nova cobrança
              </Button>
            )
          )
        }
      />
      {error && (
        <p role="alert" className={layout.notice}>
          {error}{" "}
          {access.reminders && (
            <Link className="underline" href="/settings/modules/asaas">
              Configurar Asaas
            </Link>
          )}{" "}
          <button type="button" className="underline" onClick={reload}>
            Tentar novamente
          </button>
        </p>
      )}
      {busy && (
        <p role="status" className="text-sm text-text-2">
          {data ? "Atualizando" : "Consultando"} cobranças…
        </p>
      )}
      {!!data?.failures.length && (
        <p role="alert" className={layout.notice}>
          Dados parciais. Falha na consulta de {data.failures.length} vínculo(s) do Asaas.{" "}
          <button className="underline" disabled={busy} onClick={reload}>
            Atualizar dados
          </button>
        </p>
      )}
      {data &&
        (tab === "inicio" ? (
          <FinanceOverview data={data} />
        ) : (
          <ChargeList
            key={JSON.stringify([tab, ledgerFilters, initialDetail, data.environment])}
            links={tab === "vinculos" && access.canWrite}
            data={data}
            canWrite={access.canWrite}
            filters={ledgerFilters}
            initialDetail={initialDetail}
            reload={reload}
          />
        ))}
      {creating && <NewCharge inter={access.inter} onClose={() => setCreating(false)} onUpdated={reload} />}
    </>
  );
}

function ChargeList({
  data,
  links,
  canWrite,
  filters,
  initialDetail,
  reload,
}: {
  data: Ledger;
  links: boolean;
  canWrite: boolean;
  filters?: LedgerFilters;
  initialDetail?: string;
  reload: () => void;
}) {
  const router = useRouter();
  const openSubscription = (id: string) =>
    router.push("/recorrencias?aba=assinaturas&assinatura=" + encodeURIComponent(id));
  if (links)
    return (
      <FinanceLinks
        data={data}
        onChange={reload}
        openSubscription={openSubscription}
        openCharge={(id) =>
          router.push("/recorrencias?aba=cobrancas&cobranca=" + encodeURIComponent(id))
        }
      />
    );
  return (
    <FinanceLedger
      data={data}
      canWrite={canWrite}
      initialFilters={filters}
      initialDetail={initialDetail}
      onChange={reload}
      openSubscription={openSubscription}
      renderMetrics={(rows, onSelect) => <FinanceMetrics rows={rows} onSelect={onSelect} />}
    />
  );
}

function Subscriptions({
  canWrite,
  canCancel,
  fiscal,
  inter,
  reminders,
  subscriptionId,
}: FinanceAccess & { canCancel: boolean; subscriptionId?: string }) {
  const [stopping, setStopping] = useState<Overview["rows"][number] | null>(null);
  const [importing, setImporting] = useState(false);
  const [data, setData] = useState<Overview | null>(null),
    [version, setVersion] = useState(0),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true),
    [query, setQuery] = useState(""),
    [focusedId, setFocusedId] = useState(subscriptionId),
    [page, setPage] = useState(0),
    [expanded, setExpanded] = useState(subscriptionId || ""),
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
    if (importing) return;
    const a = new AbortController();
    setLoading(true);
    setError("");
    load<Overview>(api, { signal: a.signal })
      .then((d) => {
        if (a.signal.aborted) return;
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
  }, [version, importing]);
  if (canWrite && importing) {
    return (
      <SubscriptionImport
        onClose={(completed) => {
          if (completed) {
            setQuery("");
            setStatus("all");
            setFocusedId(undefined);
            setExpanded("");
            setVersion((v) => v + 1);
          }
          setImporting(false);
        }}
      />
    );
  }
  const isActive = (row: Overview["rows"][number]) => !row.deleted && row.status === "ACTIVE";
  const subscriptions = data?.rows ?? [];
  const filtered = subscriptions.filter((row) => {
    const matches = status === "all" || (status === "active" ? isActive(row) : !isActive(row));
    return (
      matches &&
      (!focusedId || row.id === focusedId) &&
      [row.name, row.description, row.id]
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(query.trim().toLocaleLowerCase("pt-BR"))
    );
  });
  const rows = filtered.sort(
    (a, b) =>
      Number(isActive(b)) - Number(isActive(a)) ||
      (isActive(a) ? (a.nextDueDate || "9999").localeCompare(b.nextDueDate || "9999") : 0),
  );
  return (
    <>
      <FinanceHeader
        active="assinaturas"
        inter={inter}
        fiscal={fiscal}
        reminders={reminders}
        canWrite={canWrite}
        onRefresh={() => setVersion((v) => v + 1)}
        refreshing={loading}
        environment={data ? envName(data) : undefined}
        actions={
          canWrite && (
            <Button type="button" onClick={() => setImporting(true)}>
              <CloudDownload size={16} aria-hidden />
              Importar do Asaas
            </Button>
          )
        }
      />
      {error && (
        <p role="alert" className={layout.notice}>
          {error}{" "}
          {reminders && (
            <Link className="underline" href="/settings/modules/asaas">
              Configurar Asaas
            </Link>
          )}
        </p>
      )}
      {loading && <p role="status">Consultando assinaturas…</p>}
      {data && (
        <>
          <div className={layout.metrics}>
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
                <Metric
                  key={label}
                  icon={Icon}
                  label={label}
                  value={value}
                  tone={
                    tone === "forecast"
                      ? "blue"
                      : tone === "open"
                        ? "amber"
                        : tone === "received"
                          ? "violet"
                          : "teal"
                  }
                />
              ))}
            </MetricGrid>
          </div>
          {data.failures.length > 0 && (
            <p role="alert" className="rounded-xl border bg-subtle p-3 text-sm">
              A consulta de {data.failures.length} assinatura(s) falhou. A lista e os totais estão
              parciais. Selecione Atualizar para tentar novamente.
            </p>
          )}
          {data.pending.map((r) => (
            <div className="rounded-lg border p-3" key={r.id}>
              Aguardando confirmação · {r.name} · {r.title}{" "}
              {canWrite && (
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
                      setError(e instanceof Error ? e.message : "Falha na consulta.");
                    }
                  }}
                >
                  Consultar solicitação
                </button>
              )}
            </div>
          ))}
          <section className={styles.list + " " + styles.subscriptions} aria-label="Assinaturas">
            <div className={styles.toolbar}>
              <div className={styles.directoryHeading}>
                <Layers3 size={20} aria-hidden />
                <h2>Assinaturas</h2>
                <span>{rows.length}</span>
                {focusedId && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setFocusedId(undefined);
                      setExpanded("");
                      setStatus("all");
                      setQuery("");
                      setPage(0);
                    }}
                  >
                    Ver todas
                  </Button>
                )}
              </div>
              <label className={styles.search}>
                <Search size={16} aria-hidden />
                <input
                  aria-label="Buscar assinatura"
                  placeholder="Buscar cliente ou serviço"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setFocusedId(undefined);
                    setPage(0);
                  }}
                />
              </label>
            </div>
            <div className={styles.filters} role="group" aria-label="Situação da assinatura">
              {[
                { key: "all", label: "Todas", count: subscriptions.length },
                {
                  key: "active",
                  label: "Ativas",
                  count: data.metrics.active,
                },
                {
                  key: "inactive",
                  label: "Inativas",
                  count: subscriptions.length - data.metrics.active,
                },
              ].map((f) => (
                <button
                  key={f.key}
                  aria-pressed={status === f.key}
                  onClick={() => {
                    setStatus(f.key);
                    setFocusedId(undefined);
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
                      setFocusedId(undefined);
                      setPage(0);
                    }}
                  >
                    Limpar filtros
                  </button>
                ) : (
                  <span>
                    {canWrite
                      ? "Importe as assinaturas do Asaas ou crie uma pelas cobranças de uma oferta."
                      : "As assinaturas acompanhadas aparecerão aqui."}
                  </span>
                )}
              </div>
            ) : (
              <div className={layout.columns} aria-hidden="true">
                <span>Cliente e serviço</span>
                <span>Origem</span>
                <span>Próximo vencimento</span>
                <span>Situação</span>
                <span>Valor por ciclo</span>
                <span />
              </div>
            )}
            {rows.slice(page * 20, page * 20 + 20).map((r) => (
              <article className={styles.record} data-open={expanded === r.id} key={r.id}>
                <button
                  type="button"
                  className={layout.subRow}
                  aria-expanded={expanded === r.id}
                  aria-controls={expanded === r.id ? "faturas-" + r.id : undefined}
                  onClick={() => setExpanded(expanded === r.id ? "" : r.id)}
                >
                  <span className={layout.identity}>
                    <span className={layout.avatar} aria-hidden>
                      {initials(r.name?.startsWith("cus_") ? "Cliente Asaas" : r.name)}
                    </span>
                    <span className={layout.person}>
                      <b>{r.name?.startsWith("cus_") ? "Cliente Asaas" : r.name}</b>
                      <small>{r.description || "Assinatura"}</small>
                    </span>
                  </span>
                  <span className={layout.origin}>
                    {r.lead ? <Repeat2 size={14} /> : <CloudDownload size={14} />}
                    {r.lead ? "CRM" : "Asaas"}
                  </span>
                  <span className={layout.nextDate}>
                    <span className={layout.mobile}>Próxima · </span>
                    {isActive(r) ? date(r.nextDueDate) : "—"}
                  </span>
                  <span className={isActive(r) ? styles.active : styles.status}>
                    {r.deleted ? "Encerrada" : labels[r.status] || r.status}
                  </span>
                  <span className={layout.amount}>
                    <b>{formatBRL(Math.round(r.value * 100))}</b>
                    <small>{cycles[r.cycle]}</small>
                  </span>
                  <ChevronDown size={16} aria-hidden />
                </button>
                {expanded === r.id && (
                  <div id={"faturas-" + r.id} className={styles.details}>
                    <div className={styles.invoiceHeading}>
                      <strong className="mr-auto flex items-center gap-2">
                        <ReceiptText aria-hidden size={16} /> Faturas da assinatura
                      </strong>
                      {r.imported && (
                        <small className="text-text-2">
                          Importada do Asaas{r.contactId && " · Contato vinculado"}
                        </small>
                      )}
                      {canWrite && !r.lead && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setStopping(r)}
                        >
                          <Unlink2 size={14} aria-hidden />
                          Parar de acompanhar
                        </Button>
                      )}
                      {canWrite && canCancel && r.lead && !r.deleted && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEndingError("");
                            setEnding(r);
                          }}
                        >
                          <CircleOff size={14} aria-hidden /> Encerrar assinatura
                        </Button>
                      )}
                      {r.lead && (
                        <Link href={"/pipeline?oferta=" + encodeURIComponent(r.lead)}>
                          Abrir oferta <ArrowUpRight className="inline" size={13} aria-hidden />
                        </Link>
                      )}
                    </div>
                    <InvoiceList
                      key={version}
                      id={r.id}
                      env={data.environment}
                      simulated={data.simulated}
                      canWrite={canWrite}
                    />
                  </div>
                )}
              </article>
            ))}
            {rows.length > 20 && (
              <div className="flex items-center justify-end gap-3 border-t p-3 text-sm">
                <PageControls
                  page={page + 1}
                  pages={Math.ceil(rows.length / 20)}
                  previous={
                    <Button disabled={!page} onClick={() => setPage(page - 1)}>
                      <PageLeft aria-hidden />
                      <span>Anterior</span>
                    </Button>
                  }
                  next={
                    <Button
                      disabled={(page + 1) * 20 >= rows.length}
                      onClick={() => setPage(page + 1)}
                    >
                      <span>Próxima</span>
                      <PageRight aria-hidden />
                    </Button>
                  }
                />
              </div>
            )}
          </section>
        </>
      )}
      {stopping && data && (
        <StopTracking
          id={stopping.id}
          title={stopping.description || stopping.name}
          environment={data.environment}
          onClose={() => setStopping(null)}
          onChange={() => {
            setStopping(null);
            setExpanded("");
            setQuery("");
            setVersion((v) => v + 1);
          }}
        />
      )}
      {ending && (
        <CrmDialog
          confirmation="danger"
          title="Encerrar assinatura?"
          description={ending.description || ending.name}
          icon={CircleOff}
          busy={endingBusy}
          onClose={() => setEnding(null)}
          footer={
            <>
              <Button variant="outline" disabled={endingBusy} onClick={() => setEnding(null)}>
                Voltar
              </Button>
              <Button
                variant="destructive"
                disabled={endingBusy}
                onClick={() => void endSubscription()}
              >
                {endingBusy ? "Encerrando…" : "Confirmar encerramento"}
              </Button>
            </>
          }
        >
          <p className="text-sm text-text-2">
            O Asaas também excluirá as faturas pendentes e vencidas desta assinatura.
          </p>
          {endingError && (
            <p className="mt-3 text-sm text-danger-text" role="alert">
              {endingError}
            </p>
          )}
        </CrmDialog>
      )}
    </>
  );
}
