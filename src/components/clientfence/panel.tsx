"use client";
import {PageControls} from "@/components/ui/page-controls";
import {ChevronLeft as PageLeft, ChevronRight as PageRight} from "lucide-react";
import { BriefcaseBusiness, ContactRound, ExternalLink, ReceiptText, Ticket, X } from "lucide-react";
import panel from "@/components/customer-panel.module.css";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { ContactProfile } from "@/lib/contact-profile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WORDPANE_CLIENT_AREA } from "@/lib/clientfence-label";
import { formFieldClass } from "@/components/ui/form-field";
import profile from "@/components/contacts/profile-dialog.module.css";
import styles from "./panel.module.css";
type State = { enabled: boolean; canComplete?: boolean; revision: string; clientId: number | null };
type Changes = {previousRevision:string;revision:string;patch:ContactProfile;phone:string};
type Match = { id: number; name: string; email: string };
type Item = {
  id: number;
  title: string;
  status: string;
  date: string;
  amount: string;
  currency: string;
  period?: string;
  url: string | null;
};
const records = {
  orders: { label: "Serviços", icon: BriefcaseBusiness, empty: "Nenhum serviço encontrado." },
  invoices: { label: "Faturas em aberto", icon: ReceiptText, empty: "Nenhuma fatura em aberto." },
  tickets: { label: "Chamados", icon: Ticket, empty: "Nenhum chamado encontrado." },
};
type Kind = keyof typeof records;
type Tab = Kind | "registration";
const tabs = [
  { id: "orders", label: records.orders.label, icon: records.orders.icon },
  { id: "invoices", label: "Faturas", icon: records.invoices.icon },
  { id: "tickets", label: records.tickets.label, icon: records.tickets.icon },
  { id: "registration", label: "Cadastro", icon: ContactRound },
] as const satisfies readonly { id: Tab; label: string; icon: typeof ContactRound }[];
const initialSelection = { active: "orders" as Tab, visited: new Set<Tab>(["orders"]) };
const statuses: Record<string, string> = {
  active: "Ativo",
  suspended: "Suspenso",
  canceled: "Cancelado",
  unpaid: "Em aberto",
  open: "Aberto",
  closed: "Fechado",
  on_hold: "Aguardando",
  pending_setup: "Ativação pendente",
  failed_setup: "Falha na ativação",
  failed_renew: "Falha na renovação",
};
async function remote<T>(
  url: string,
  data?: object,
  signal?: AbortSignal
): Promise<T> {
  const r = await fetch(url, {
    cache: "no-store",
    method: data ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
    signal,
  });
  const d = await r.json();
  if (!r.ok) throw Error(d.error?.message || "Falha na consulta.");
  return d;
}

function RecordList({ url, kind, onDraft }: {
  url: string;
  kind: Kind;
  onDraft?: (text: string) => void;
}) {
  const { label, empty } = records[kind];
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [selection, setRecordsSelection] = useState<Record<number, string[]>>({});
  const statusOptions = kind === "orders" ? ["active","suspended","canceled","pending_setup","failed_setup","failed_renew"]
    : kind === "tickets" ? ["open","on_hold","closed"] : [];
  const filtered = Boolean(query || status);
  const [result, setResult] = useState<{ pages: number; items: Item[] } | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setResult(null);
    setError("");
    const timer = setTimeout(() => {
      void remote<{ pages: number; items: Item[] }>(
        url, { action: "records", kind, page, query, status: status || undefined }, controller.signal,
      ).then(data => {
        if (!controller.signal.aborted) setResult(data);
      }).catch((failure: Error) => {
        if (!controller.signal.aborted) setError(failure.message);
      });
    }, query ? 220 : 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [url, kind, page, query, status, retry]);

  return (
    <section className={profile.section} aria-label={label}>
      <div className="grid gap-2 rounded-xl border bg-subtle p-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm font-medium">
          Buscar {label.toLocaleLowerCase("pt-BR")}
          <Input type="search" value={query} maxLength={120} placeholder="Nome ou número"
            onChange={event => { setQuery(event.target.value); setPage(1); setRecordsSelection({}); }}/>
        </label>
        {statusOptions.length > 0 && <label className="grid gap-1 text-sm font-medium">
          Situação
          <select className={formFieldClass} value={status}
            onChange={event => { setStatus(event.target.value); setPage(1); setRecordsSelection({}); }}>
            <option value="">Todas as situações</option>
            {statusOptions.map(key => <option key={key} value={key}>{statuses[key]}</option>)}
          </select>
        </label>}
      </div>
      {kind === "invoices" && <h3 className="text-sm font-semibold">{label}</h3>}
      {error ? (
        <div className="space-y-2">
          <p className="text-xs text-danger-text" role="alert">{error}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => setRetry(value => value + 1)}>
            Tentar novamente
          </Button>
        </div>
      ) : !result ? (
        <p className="text-sm text-text-2" role="status">Carregando…</p>
      ) : result.items.length === 0 ? (
        <p className="text-sm text-text-2">{filtered ? "Nenhum registro corresponde aos filtros nesta página." : empty}</p>
      ) : (
        <ul className={styles.records}>
          {result.items.map(item => {
            const info = [
              { key: "status", label: "Situação", value: statuses[item.status] || item.status },
              { key: "date", label: kind === "tickets" ? "Atualizado em" : "Vencimento", value: item.date && item.date.split("-").reverse().join("/") },
              { key: "amount", label: "Valor", value: item.amount && (item.currency + " " + item.amount).trim() },
              { key: "period", label: "Período", value: item.period ?? "" },
              { key: "url", label: kind === "tickets" ? "Link do ticket" : "Link da fatura", value: item.url ?? "" },
            ].filter(field => field.value);
            const marked = selection[item.id] ?? [];
            return <li key={item.id} className="space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <strong className="min-w-0 break-words text-sm">{kind === "tickets" ? "#" + item.id + " · " : ""}{item.title}</strong>
                {item.url && <a className="inline-flex items-center gap-1 text-xs font-medium text-brand-text hover:underline"
                  href={item.url} rel="noreferrer" target="_blank">
                  {kind === "tickets" ? "Abrir ticket" : "Abrir fatura"} <ExternalLink size={12} aria-hidden />
                </a>}
              </div>
              <div className="grid gap-1.5 rounded-lg bg-subtle p-2.5">
                {info.map(field => {
                  const text = field.key === "url" ? field.label : field.label + " · " + field.value;
                  return onDraft ? <label key={field.key} className="flex min-w-0 items-start gap-2 text-sm">
                    <input type="checkbox" className="mt-1 shrink-0 accent-primary" checked={marked.includes(field.key)}
                      onChange={event => setRecordsSelection(previous => ({
                        ...previous, [item.id]: event.target.checked ? [...marked, field.key] : marked.filter(key => key !== field.key),
                      }))}/>
                    <span className="break-words">{text}</span>
                  </label> : field.key !== "url" && <p key={field.key} className="break-words text-sm">{text}</p>;
                })}
              </div>
              {onDraft && info.length > 0 && <Button type="button" size="sm" variant="outline" disabled={!marked.length}
                onClick={() => onDraft([
                  (kind === "tickets" ? "Ticket #" + item.id + " · " : kind === "invoices" ? "Fatura " : "Serviço · ") + item.title,
                  ...info.filter(field => marked.includes(field.key)).map(field => field.label + ": " + field.value),
                ].join("\n"))}>Adicionar à resposta</Button>}
            </li>;
          })}
        </ul>
      )}
      {result && result.pages > 1 && (
        <nav aria-label={"Páginas de " + label.toLowerCase()} className="flex items-center justify-between gap-1 text-xs">
          <PageControls page={page} pages={result.pages}
            previous={<Button type="button" size="icon" variant="outline" aria-label="Página anterior" disabled={page <= 1} onClick={() => { setPage(page - 1); setRecordsSelection({}); }}><PageLeft aria-hidden/><span>Anterior</span></Button>}
            next={<Button type="button" size="icon" variant="outline" aria-label="Próxima página" disabled={page >= result.pages} onClick={() => { setPage(page + 1); setRecordsSelection({}); }}><span>Próxima</span><PageRight aria-hidden/></Button>} />
        </nav>
      )}
    </section>
  );
}

export function FencePanel({
  id,
  name,
  onDraft,
  inConversation = false,
  onProfileCompleted,
  renderRegistration,
}: {
  id: string;
  name: string;
  inConversation?: boolean;
  onDraft?: (text: string) => void;
  onProfileCompleted?: (changes: Changes) => void;
  renderRegistration?: (insertInConversation?: (text: string) => void) => ReactNode;
}) {
  const url = "/api/contacts/" + encodeURIComponent(id) + "/clientfence";
  const dialog = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const heading = useId();
  const [selection, setSelection] = useState(initialSelection);
  const [state, setState] = useState<State | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(name);
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [connectionError, setConnectionError] = useState(false);
  const [connectionRetry, setConnectionRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setConnectionError(false);
    void remote<State>(url, undefined, controller.signal).then(data => {
      if (!controller.signal.aborted) setState(data);
    }).catch(() => {
      if (!controller.signal.aborted) setConnectionError(true);
    });
    return () => controller.abort();
  }, [url, connectionRetry]);

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível concluir a operação.");
    } finally {
      setBusy(false);
    }
  }

  function search() {
    if (!state?.enabled || query.trim().length < 2) return;
    void perform(async () => {
      const found = await remote<{ items: Match[]; revision: string }>(url, { action: "search", query: query.trim() });
      if (found.revision !== state.revision) {
        setConnectionRetry(value => value + 1);
        throw Error("A conexão mudou. Tente buscar novamente.");
      }
      setMatches(found.items);
    });
  }

  function bind(clientId: number, remove = false) {
    if (!state?.enabled) return;
    void perform(async () => {
      await remote(url, { action: remove ? "unlink" : "link", clientId, revision: state.revision });
      setMatches(null);
      setSelection(initialSelection);
      setState({ ...state, clientId: remove ? null : clientId });
    });
  }

  function completeProfile() {
    if (!state?.clientId) return;
    void perform(async () => {
      const result = await remote<{ count: number; conflict: boolean; changes?: Changes }>(
        url, { action: "completeProfile", revision: state.revision, clientId: state.clientId, includeChanges: !!onProfileCompleted },
      );
      if (result.changes) onProfileCompleted?.(result.changes);
      if (result.conflict) {
        setError("Os documentos divergem. Revise o vínculo antes de completar o cadastro.");
      } else {
        setNotice(result.count
          ? `${result.count} ${result.count === 1 ? "campo preenchido" : "campos preenchidos"} no contato.`
          : "O cadastro já contém todos os dados disponíveis.");
      }
    });
  }

  function selectTab(tab: Tab) {
    setSelection(previous => ({ active: tab, visited: new Set([...previous.visited, tab]) }));
    if (content.current) content.current.scrollTop = 0;
  }

  function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const positions: Record<string, number> = {
      ArrowLeft: (index + tabs.length - 1) % tabs.length,
      ArrowRight: (index + 1) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const position = positions[event.key];
    if (position === undefined) return;
    const next = tabs[position];
    if (!next) return;
    event.preventDefault();
    selectTab(next.id);
    dialog.current?.ownerDocument.getElementById(heading + "-" + next.id)?.focus();
  }

  if (!state?.enabled && !renderRegistration) return null;
  const title = state?.enabled || state === null ? WORDPANE_CLIENT_AREA : "Cadastro do cliente";
  const linked = Boolean(state?.enabled && state.clientId);
  const insert = onDraft ? (text: string) => {
    dialog.current?.close();
    onDraft(text);
  } : undefined;

  return (
    <>
      <button
        type="button"
        className={inConversation ? panel.offerAction : "inline-flex items-center gap-2 rounded-full border px-3 py-2 text-sm font-medium hover:bg-subtle"}
        aria-haspopup="dialog"
        onClick={() => {
          setSelection(initialSelection);
          dialog.current?.showModal();
          setOpen(true);
          if (state?.enabled && !state.clientId && !matches && !busy) search();
        }}
      >
        <ContactRound size={16} aria-hidden /> {title}
      </button>
      <dialog
        ref={dialog}
        className={profile.dialog + " " + styles.dialog}
        aria-labelledby={heading}
        onClose={() => setOpen(false)}
        onCancel={event => {
          event.stopPropagation();
          if (busy) event.preventDefault();
        }}
      >
        <div className={profile.frame}>
          <header className={profile.hero}>
            <span className={profile.avatar}><ContactRound size={22} aria-hidden /></span>
            <div className="min-w-0 flex-1">
              <small id={heading}>{title}</small>
              <h2>{name}</h2>
              {linked && <p className="text-sm text-text-2">Cliente #{state?.clientId}</p>}
            </div>
            <Button type="button" variant="ghost" size="icon" aria-label="Fechar área de clientes" disabled={busy}
              onClick={() => dialog.current?.close()}>
              <X size={18} aria-hidden />
            </Button>
          </header>
          {open && linked && (
            <nav className={profile.tabs} role="tablist" aria-label="Seções da área de clientes">
              {tabs.map(({ id: tab, label, icon: Icon }, index) => (
                <button type="button" key={tab} role="tab" id={heading + "-" + tab}
                  aria-selected={selection.active === tab} aria-controls={heading + "-panel-" + tab}
                  tabIndex={selection.active === tab ? 0 : -1}
                  onClick={() => selectTab(tab)}
                  onKeyDown={event => moveTab(event, index)}>
                  <Icon size={15} aria-hidden />
                  {label}
                </button>
              ))}
            </nav>
          )}
          {open && <div ref={content} className={profile.content + " " + styles.content}>
            {connectionError && (
              <p className="rounded-lg border bg-card p-3 text-sm" role="alert">
                Não foi possível consultar a área de clientes.{" "}
                <button type="button" className="font-medium underline" onClick={() => setConnectionRetry(value => value + 1)}>Tentar novamente</button>
              </p>
            )}
            {!state && !connectionError && <p className="text-sm text-text-2" role="status">Consultando a integração…</p>}
            {linked ? tabs.map(({ id: tab }) => (
              <div key={state?.clientId + "-" + tab} role="tabpanel" id={heading + "-panel-" + tab}
                aria-labelledby={heading + "-" + tab} hidden={selection.active !== tab} tabIndex={0}>
                {selection.visited.has(tab) && (tab === "registration" ? (
                  <section className={profile.section} aria-label="Cadastro">
                    {state?.canComplete && (
                      <Button type="button" variant="outline" className="h-auto justify-self-start whitespace-normal py-2"
                        disabled={busy} onClick={completeProfile}>
                        Completar pela área de clientes
                      </Button>
                    )}
                    {renderRegistration?.(insert)}
                    {state?.clientId && (
                      <Button type="button" size="sm" variant="ghost" className="justify-self-start text-text-2"
                        disabled={busy} onClick={() => bind(state.clientId!, true)}>
                        Desvincular cliente
                      </Button>
                    )}
                  </section>
                ) : <RecordList url={url} kind={tab} onDraft={insert} />)}
              </div>
            )) : (
              <>
                {state?.enabled && (
                  <section className={profile.section} aria-label="Vincular cliente">
                    <h3 className="text-sm font-semibold">Vincular cliente</h3>
                    <p className="text-xs text-text-2">O vínculo libera serviços, faturas e chamados neste painel.</p>
                    <div className="grid min-w-0 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                    <label className="grid min-w-0 gap-1 text-sm">
                      Nome ou e-mail
                      <Input value={query} maxLength={120} onChange={event => setQuery(event.target.value)}
                        onKeyDown={event => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            if (!busy) search();
                          }
                        }} />
                    </label>
                    <Button type="button" variant="outline" disabled={busy || query.trim().length < 2} onClick={search}>Buscar cliente</Button>
                    </div>
                    {matches?.map(match => (
                      <div key={match.id} className="flex flex-wrap items-center gap-3 rounded-xl border p-3 text-sm">
                        <div className="min-w-0 flex-auto [overflow-wrap:anywhere]">
                        <strong className="break-words">{match.name} · #{match.id}</strong>
                        <p className="break-words text-xs text-text-2">{match.email}</p>
                        </div>
                        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => bind(match.id)}>Confirmar vínculo</Button>
                      </div>
                    ))}
                    {matches?.length === 0 && <p className="text-xs text-text-2">Nenhum cliente encontrado.</p>}
                  </section>
                )}
                {renderRegistration && (
                  <section className={profile.section} aria-label="Cadastro">
                    {state?.enabled && <h3 className="text-sm font-semibold">Cadastro</h3>}
                    {renderRegistration(insert)}
                  </section>
                )}
              </>
            )}
            {busy && <p role="status" className="text-sm text-text-2">Consultando…</p>}
            {notice && <p role="status" className="text-sm text-brand-text">{notice}</p>}
            {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
          </div>}
        </div>
      </dialog>
    </>
  );
}
