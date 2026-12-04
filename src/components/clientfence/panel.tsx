"use client";
import { ContactRound, ChevronDown } from "lucide-react";
import panel from "@/components/customer-panel.module.css";
import { useEffect, useState } from "react";
import type { ContactProfile } from "@/lib/contact-profile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  url: string | null;
};
const tabs = {
  orders: "Serviços",
  invoices: "Faturas em aberto",
  tickets: "Chamados",
};
type Kind = keyof typeof tabs;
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
export function FencePanel({
  id,
  name,
  onDraft,
  inConversation = false,
  onProfileCompleted,
}: {
  id: string;
  name: string;
  inConversation?: boolean;
  onDraft?: (text: string) => void;
  onProfileCompleted?: (changes:Changes) => void;
}) {
  const url = "/api/contacts/" + encodeURIComponent(id) + "/clientfence";
  const [state, setState] = useState<State | null>(null),
    [open, setOpen] = useState(false),
    [query, setQuery] = useState(name),
    [matches, setMatches] = useState<Match[]>([]),
    [kind, setKind] = useState<Kind>("orders"),
    [page, setPage] = useState(1),
    [result, setResult] = useState<{ pages: number; items: Item[] } | null>(
      null
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [refresh, reload] = useState(0),
    [notice,setNotice]=useState(""),
    [searched, setSearched] = useState("");
  useEffect(() => {
    const ac = new AbortController();
    remote<State>(url, undefined, ac.signal)
      .then(setState)
      .catch(() => {});
    return () => ac.abort();
  }, [url]);
  useEffect(() => {
    if (!state?.enabled || !open) return;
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
  }, [url, state, open, kind, page, searched, name, refresh]);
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
      setNotice("");
      setState({ ...state, clientId: remove ? null : clientId });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao alterar o vínculo.");
    } finally {
      setBusy(false);
    }
  }
  if (!state?.enabled) return null;
  return (
    <section className={inConversation ? "space-y-2 text-sm" : "my-3 space-y-2 rounded-md border p-3 text-sm"}>
      <button
        type="button"
        className={inConversation ? panel.offerAction : "w-full text-left font-semibold"}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {inConversation && <ContactRound aria-hidden />} Área de clientes · WordPane {inConversation ? <ChevronDown aria-hidden className={open ? "rotate-180" : ""} /> : open ? "▴" : "▾"}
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
              {state.canComplete && <div className="space-y-1">
                <Button type="button" size="sm" variant="outline" disabled={busy} onClick={async () => {
                  setBusy(true); setError(""); setNotice("");
                  try {
                    const data = await remote<{count:number; conflict:boolean; changes?:Changes}>(url, {
                      action:"completeProfile",revision:state.revision,clientId:state.clientId,includeChanges:!!onProfileCompleted
                    });
                    if (data.changes) onProfileCompleted?.(data.changes);
                    setNotice(data.conflict ? "Os documentos divergem. Revise o vínculo antes de completar o cadastro." : data.count ? data.count+" campo(s) preenchido(s) no contato." : "O cadastro já contém todos os dados disponíveis.");
                  } catch (e) { setError(e instanceof Error ? e.message : "Falha ao completar o cadastro."); }
                  finally {setBusy(false);}
                }}>Completar cadastro do contato</Button>
                {notice && <p role="status">{notice}</p>}
              </div>}
              <div className="flex flex-wrap gap-1">
                {(Object.keys(tabs) as Kind[]).map((k) => (
                  <Button
                    key={k}
                    size="sm"
                    variant={kind === k ? "default" : "outline"}
                    onClick={() => {
                      setKind(k);
                      setPage(1);
                    }}
                  >
                    {tabs[k]}
                  </Button>
                ))}
              </div>
              {result?.items.map((r) => (
                <article key={r.id} className="border-t py-2">
                  <strong>{r.title}</strong>
                  <p>
                    {[
                      statuses[r.status] || r.status,
                      r.amount && r.currency + " " + r.amount,
                      r.date && r.date.split("-").reverse().join("/"),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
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
                    disabled={page === 1}
                    onClick={() => setPage(page - 1)}
                  >
                    Anterior
                  </button>
                  <span>
                    {page} de {result.pages}
                  </span>
                  <button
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
