"use client";
import { ContactRound, X } from "lucide-react";
import panel from "@/components/customer-panel.module.css";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ContactProfile } from "@/lib/contact-profile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RegistrationDetails } from "@/components/inbox/registration-details";

type State = { enabled: boolean; canComplete?: boolean; revision: string; clientId: number | null };
type Changes = { previousRevision: string; revision: string; patch: ContactProfile; phone: string };
type Match = { id: number; name: string; email: string };
type Item = {
  id: number;
  title: string;
  status: string;
  date: string;
  amount: string;
  currency: string;
  url: string | null;
};
type Page = { pages: number; items: Item[] };
type Board = Page | { error: string };
const inlineTabs = {
  orders: "Serviços",
  invoices: "Faturas em aberto",
  tickets: "Chamados",
};
const columnTitles = {
  orders: "Serviços",
  invoices: "Faturas",
  tickets: "Chamados",
};
type Kind = keyof typeof columnTitles;
const emptyCopy: Record<Kind, string> = {
  orders: "Nenhum serviço.",
  invoices: "Nenhuma fatura em aberto.",
  tickets: "Nenhum chamado.",
};
const unlinkedCopy: Record<Kind, string> = {
  orders: "Nenhum cliente vinculado. Os serviços aparecem depois do vínculo.",
  invoices: "Nenhum cliente vinculado. As faturas aparecem depois do vínculo.",
  tickets: "Nenhum cliente vinculado. Os chamados aparecem depois do vínculo.",
};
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
const firstPage = { orders: 1, invoices: 1, tickets: 1 };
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
function recordLine(r: Item) {
  return [
    statuses[r.status] || r.status,
    r.amount && r.currency + " " + r.amount,
    r.date && r.date.split("-").reverse().join("/"),
  ]
    .filter(Boolean)
    .join(" · ");
}
export function FencePanel({
  id,
  name,
  phone,
  onDraft,
  inConversation = false,
  registrationRefresh = 0,
  onProfileCompleted,
}: {
  id: string;
  name: string;
  phone?: string | null;
  inConversation?: boolean;
  registrationRefresh?: number;
  onDraft?: (text: string) => void;
  onProfileCompleted?: (changes: Changes) => void;
}) {
  const url = "/api/contacts/" + encodeURIComponent(id) + "/clientfence";
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, setState] = useState<State | null>(null),
    [unavailable, setUnavailable] = useState(false),
    [statusTry, setStatusTry] = useState(0),
    [open, setOpen] = useState(false),
    [query, setQuery] = useState(name),
    [matches, setMatches] = useState<Match[]>([]),
    [kind, setKind] = useState<Kind>("orders"),
    [page, setPage] = useState(1),
    [pages, setPages] = useState(firstPage),
    [boards, setBoards] = useState<Partial<Record<Kind, Board>>>({}),
    [result, setResult] = useState<Page | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [refresh, reload] = useState(0),
    [notice, setNotice] = useState(""),
    [searched, setSearched] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    setUnavailable(false);
    remote<State>(url, undefined, ac.signal)
      .then((next) => {
        setState(next);
        setUnavailable(false);
      })
      .catch(() => {
        if (!ac.signal.aborted) setUnavailable(true);
      });
    return () => ac.abort();
  }, [url, statusTry]);
  useEffect(() => {
    if (!state?.enabled || !open) return;
    if (inConversation && state.clientId) return;
    const ac = new AbortController();
    setError("");
    setResult(null);
    setMatches([]);
    setBusy(true);
    async function load() {
      if (state!.clientId) {
        setResult(
          await remote(url, { action: "records", kind, page }, ac.signal)
        );
      } else {
        const search = searched || name.trim();
        if (search.length < 2) return;
        const d = await remote<{ items: Match[]; revision: string }>(
          url,
          { action: "search", query: search },
          ac.signal
        );
        if (d.revision !== state!.revision)
          throw Error("A conexão mudou. Reabra a conversa.");
        setMatches(d.items);
      }
    }
    load()
      .catch((e) => {
        if (!ac.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!ac.signal.aborted) setBusy(false);
      });
    return () => ac.abort();
  }, [url, state, open, kind, page, searched, name, refresh, inConversation]);
  useEffect(() => {
    if (!inConversation || !state?.enabled || !open || !state.clientId) return;
    const ac = new AbortController();
    setError("");
    setBusy(true);
    void Promise.all(
      (Object.keys(columnTitles) as Kind[]).map(async (column) => {
        try {
          const data = await remote<Page>(
            url,
            { action: "records", kind: column, page: pages[column] },
            ac.signal
          );
          return [column, data] as const;
        } catch (e) {
          if (ac.signal.aborted) throw e;
          return [
            column,
            { error: e instanceof Error ? e.message : "Falha na consulta." },
          ] as const;
        }
      })
    )
      .then((entries) => {
        if (!ac.signal.aborted) setBoards(Object.fromEntries(entries));
      })
      .catch((e) => {
        if (!ac.signal.aborted)
          setError(e instanceof Error ? e.message : "Falha na consulta.");
      })
      .finally(() => {
        if (!ac.signal.aborted) setBusy(false);
      });
    return () => ac.abort();
  }, [inConversation, url, state, open, pages, refresh]);
  useEffect(() => {
    if (!inConversation || !open) return;
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, [inConversation, open]);
  async function bind(clientId: number, remove = false) {
    if (!state) return;
    setBusy(true);
    setError("");
    try {
      await remote(url, {
        action: remove ? "unlink" : "link",
        clientId,
        revision: state.revision,
      });
      setPage(1);
      setPages(firstPage);
      setBoards({});
      setNotice("");
      setState({ ...state, clientId: remove ? null : clientId });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao alterar o vínculo.");
    } finally {
      setBusy(false);
    }
  }
  function insert(text: string) {
    onDraft?.(text);
    dialog.current?.close();
  }
  function columnCopy(column: Kind) {
    if (unavailable) return "Não foi possível consultar a área de clientes.";
    if (!state) return "Consultando…";
    if (!state.enabled) return "A área de clientes não está conectada.";
    if (!state.clientId) return unlinkedCopy[column];
    const board = boards[column];
    if (!board) return "Consultando…";
    if ("error" in board) return board.error;
    if (!board.items.length) return emptyCopy[column];
    return "";
  }
  if (!inConversation) {
    if (!state?.enabled) return null;
    return (
      <section className="my-3 space-y-2 rounded-md border p-3 text-sm">
        <button
          type="button"
          className="w-full text-left font-semibold"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          Área de clientes {open ? "▴" : "▾"}
        </button>
        {open && (
          <>
            {state.clientId ? (
              <>
                <p>
                  Cliente #{state.clientId}{" "}
                  <button
                    type="button"
                    className="underline"
                    disabled={busy}
                    onClick={() => bind(state.clientId!, true)}
                  >
                    Desvincular
                  </button>
                </p>
                {state.canComplete && (
                  <div className="space-y-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setError("");
                        setNotice("");
                        try {
                          const data = await remote<{
                            count: number;
                            conflict: boolean;
                            changes?: Changes;
                          }>(url, {
                            action: "completeProfile",
                            revision: state.revision,
                            clientId: state.clientId,
                            includeChanges: !!onProfileCompleted,
                          });
                          if (data.changes) onProfileCompleted?.(data.changes);
                          setNotice(
                            data.conflict
                              ? "Os documentos divergem. Revise o vínculo antes de completar o cadastro."
                              : data.count
                                ? data.count + " campo(s) preenchido(s) no contato."
                                : "O cadastro já contém todos os dados disponíveis."
                          );
                        } catch (e) {
                          setError(
                            e instanceof Error
                              ? e.message
                              : "Falha ao completar o cadastro."
                          );
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      Completar cadastro do contato
                    </Button>
                    {notice && <p role="status">{notice}</p>}
                  </div>
                )}
                <div className="flex flex-wrap gap-1">
                  {(Object.keys(inlineTabs) as Kind[]).map((k) => (
                    <Button
                      key={k}
                      size="sm"
                      variant={kind === k ? "default" : "outline"}
                      onClick={() => {
                        setKind(k);
                        setPage(1);
                      }}
                    >
                      {inlineTabs[k]}
                    </Button>
                  ))}
                </div>
                {result?.items.map((r) => (
                  <article key={r.id} className="border-t py-2">
                    <strong>{r.title}</strong>
                    <p>{recordLine(r)}</p>
                    {r.url && (
                      <div className="flex flex-wrap gap-2">
                        <a
                          className="underline"
                          href={r.url}
                          rel="noreferrer"
                          target="_blank"
                        >
                          Abrir fatura
                        </a>
                        {onDraft && (
                          <button
                            type="button"
                            className="underline"
                            onClick={() =>
                              onDraft(
                                "Segue o link da sua fatura " +
                                  r.title +
                                  ": " +
                                  r.url
                              )
                            }
                          >
                            Inserir na conversa
                          </button>
                        )}
                      </div>
                    )}
                  </article>
                ))}
                {result && !result.items.length && (
                  <p>Nenhum registro nesta página.</p>
                )}
                {result && result.pages > 1 && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={page === 1}
                      onClick={() => setPage(page - 1)}
                    >
                      Anterior
                    </button>
                    <span>
                      {page} de {result.pages}
                    </span>
                    <button
                      type="button"
                      disabled={page >= result.pages}
                      onClick={() => setPage(page + 1)}
                    >
                      Próxima
                    </button>
                  </div>
                )}
              </>
            ) : (
              <>
                <label>
                  Buscar cliente por nome ou e-mail
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <Button
                  size="sm"
                  type="button"
                  variant="outline"
                  disabled={busy || query.trim().length < 2}
                  onClick={() => {
                    setSearched(query.trim());
                    reload((n) => n + 1);
                  }}
                >
                  Buscar
                </Button>
                {matches.map((m) => (
                  <div key={m.id} className="border-t py-2">
                    <strong>
                      {m.name} · #{m.id}
                    </strong>
                    <p>{m.email}</p>
                    <button
                      type="button"
                      className="text-brand-text underline"
                      disabled={busy}
                      onClick={() => bind(m.id)}
                    >
                      Confirmar vínculo
                    </button>
                  </div>
                ))}
                {!busy && !error && !matches.length && (
                  <p>Nenhum cliente encontrado.</p>
                )}
              </>
            )}
            {busy && <p role="status">Consultando…</p>}
            {error && (
              <p role="alert">
                {error}{" "}
                <button
                  type="button"
                  className="underline"
                  onClick={() => reload((n) => n + 1)}
                >
                  Tentar novamente
                </button>
              </p>
            )}
          </>
        )}
      </section>
    );
  }
  const linked = Boolean(state?.enabled && state.clientId);
  return (
    <section className="text-sm">
      <button
        type="button"
        className={panel.offerAction}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <ContactRound aria-hidden /> Área de clientes
      </button>
      {open &&
        createPortal(
          <dialog
            ref={dialog}
            className={panel.portal}
            aria-labelledby="area-clientes-titulo"
            onClose={() => setOpen(false)}
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) e.currentTarget.close();
            }}
          >
            <header className={panel.portalHead}>
              <div>
                <h2 id="area-clientes-titulo">Área de clientes</h2>
                <p>{name}</p>
              </div>
              <button
                type="button"
                className={panel.close}
                aria-label="Fechar"
                onClick={() => dialog.current?.close()}
              >
                <X aria-hidden size={16} />
              </button>
            </header>
            <div className={panel.portalBody}>
              {state?.enabled && state.clientId && (
                <p>
                  Cliente #{state.clientId}{" "}
                  <button
                    type="button"
                    className="underline"
                    disabled={busy}
                    onClick={() => bind(state.clientId!, true)}
                  >
                    Desvincular
                  </button>
                </p>
              )}
              {state?.enabled && !state.clientId && (
                <div className="space-y-2">
                  <label className="grid gap-1">
                    Buscar cliente por nome ou e-mail
                    <Input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </label>
                  <Button
                    size="sm"
                    type="button"
                    variant="outline"
                    disabled={busy || query.trim().length < 2}
                    onClick={() => {
                      setSearched(query.trim());
                      reload((n) => n + 1);
                    }}
                  >
                    Buscar
                  </Button>
                  {matches.map((m) => (
                    <div key={m.id} className="border-t py-2">
                      <strong>
                        {m.name} · #{m.id}
                      </strong>
                      <p>{m.email}</p>
                      <button
                        type="button"
                        className="text-brand-text underline"
                        disabled={busy}
                        onClick={() => bind(m.id)}
                      >
                        Confirmar vínculo
                      </button>
                    </div>
                  ))}
                  {!busy && !error && !matches.length && (
                    <p className={panel.portalEmpty}>
                      {(searched || name.trim()).length < 2
                        ? "Informe ao menos 2 caracteres para buscar o cliente."
                        : "Nenhum cliente encontrado."}
                    </p>
                  )}
                </div>
              )}
              {unavailable && (
                <p role="alert">
                  Não foi possível consultar a área de clientes.{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => setStatusTry((n) => n + 1)}
                  >
                    Tentar novamente
                  </button>
                </p>
              )}
              <div className={panel.portalColumns}>
                {(Object.keys(columnTitles) as Kind[]).map((column) => {
                  const board = boards[column];
                  const items = board && !("error" in board) ? board.items : [];
                  const message = columnCopy(column);
                  return (
                    <section key={column} className={panel.portalColumn} aria-label={columnTitles[column]}>
                      <h3 className="kicker">{columnTitles[column]}</h3>
                      {message ? (
                        <p className={panel.portalEmpty}>
                          {message}
                          {board && "error" in board && (
                            <>
                              {" "}
                              <button
                                type="button"
                                className="underline"
                                onClick={() => reload((n) => n + 1)}
                              >
                                Tentar novamente
                              </button>
                            </>
                          )}
                        </p>
                      ) : (
                        items.map((r) => (
                          <article key={r.id} className={panel.portalItem}>
                            <strong>{r.title}</strong>
                            <p>{recordLine(r)}</p>
                            {r.url && (
                              <div className="flex flex-wrap gap-2">
                                <a href={r.url} rel="noreferrer" target="_blank">
                                  Abrir fatura
                                </a>
                                {onDraft && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      insert(
                                        "Segue o link da sua fatura " +
                                          r.title +
                                          ": " +
                                          r.url
                                      )
                                    }
                                  >
                                    Inserir na conversa
                                  </button>
                                )}
                              </div>
                            )}
                          </article>
                        ))
                      )}
                      {board && !("error" in board) && board.pages > 1 && (
                        <div className={panel.portalPager}>
                          <button
                            type="button"
                            disabled={pages[column] === 1}
                            onClick={() =>
                              setPages((current) => ({
                                ...current,
                                [column]: current[column] - 1,
                              }))
                            }
                          >
                            Anterior
                          </button>
                          <span>
                            {pages[column]} de {board.pages}
                          </span>
                          <button
                            type="button"
                            disabled={pages[column] >= board.pages}
                            onClick={() =>
                              setPages((current) => ({
                                ...current,
                                [column]: current[column] + 1,
                              }))
                            }
                          >
                            Próxima
                          </button>
                        </div>
                      )}
                    </section>
                  );
                })}
                <section className={panel.portalColumn} aria-label="Cadastro">
                  <h3 className="kicker">Cadastro</h3>
                  {state?.enabled && state.clientId && state.canComplete && (
                    <div className="space-y-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          setError("");
                          setNotice("");
                          try {
                            const data = await remote<{
                              count: number;
                              conflict: boolean;
                              changes?: Changes;
                            }>(url, {
                              action: "completeProfile",
                              revision: state.revision,
                              clientId: state.clientId,
                              includeChanges: !!onProfileCompleted,
                            });
                            if (data.changes) onProfileCompleted?.(data.changes);
                            setNotice(
                              data.conflict
                                ? "Os documentos divergem. Revise o vínculo antes de completar o cadastro."
                                : data.count
                                  ? data.count + " campo(s) preenchido(s) no contato."
                                  : "O cadastro já contém todos os dados disponíveis."
                            );
                          } catch (e) {
                            setError(
                              e instanceof Error
                                ? e.message
                                : "Falha ao completar o cadastro."
                            );
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        Completar cadastro do contato
                      </Button>
                      {notice && <p role="status">{notice}</p>}
                    </div>
                  )}
                  <RegistrationDetails
                    refreshKey={registrationRefresh}
                    id={id}
                    phone={phone}
                    onDraft={onDraft ? insert : undefined}
                  />
                </section>
              </div>
              {busy && linked && <p role="status">Consultando…</p>}
              {error && (
                <p role="alert">
                  {error}{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => reload((n) => n + 1)}
                  >
                    Tentar novamente
                  </button>
                </p>
              )}
            </div>
          </dialog>,
          document.body
        )}
    </section>
  );
}
