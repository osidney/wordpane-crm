"use client";
import { useState, useRef, useEffect, type FormEvent } from "react";
import {
  ArrowLeft,
  Headset,
  Paperclip,
  Sparkles,
  Send,
  Settings2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { chatSurface } from "./chat-layout";
import { usePortalFeed } from "./portal-feed";
import { portalOrigin, portalStates, type PortalRow } from "@/lib/portal-inbox";
import { answerRequest } from "@/app/(app)/atendimento-portal/actions";
import {
  openPortalThread,
  assignPortal,
  suggestPortal,
} from "@/app/(app)/atendimento-portal/inbox-actions";
type Thread = NonNullable<Awaited<ReturnType<typeof openPortalThread>>>;
export function PortalThread({
  row,
  back,
}: {
  row: PortalRow;
  back: () => void;
}) {
  const feed = usePortalFeed();
  const [thread, setThread] = useState<Thread>(),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [draft, setDraft] = useState(""),
    [file, setFile] = useState(""),
    [revision, reload] = useState(0);
  const [agent, setAgent] = useState(""),
    [suggestion, setSuggestion] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const { id, lastId, unread } = row;
  const refresh = feed.refresh;
  const sync = useRef(refresh);
  useEffect(() => {
    sync.current = refresh;
  }, [refresh]);
  useEffect(() => {
    let active = true;
    openPortalThread(id)
      .then((data) => {
        if (!active) return;
        if (!data) throw Error();
        setThread(data);
        if (unread) sync.current();
      })
      .catch(() => {
        if (active) setNotice("Não foi possível carregar a solicitação.");
      });
    return () => {
      active = false;
    };
  }, [id, lastId, unread, revision]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "nearest" });
  }, [thread?.messages.length]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !thread) return;
    const form = event.currentTarget,
      body = new FormData(form);
    if (!draft.trim() && !file && body.get("status") === row.status) {
      setNotice("Escreva uma resposta ou altere a situação.");
      return;
    }
    body.set("expected", thread.messages.at(-1)?.id ?? "");
    setBusy(true);
    setNotice("");
    try {
      const result = await answerRequest(id, {}, body);
      if (result.error) {
        setNotice(result.error);
        refresh();
        return;
      }
      form.reset();
      setDraft("");
      setFile("");
      setSuggestion("");
      setNotice("Atualização publicada no portal.");
      reload((n) => n + 1);
      refresh();
    } catch {
      setNotice(
        "Não foi possível confirmar. Confira o histórico antes de reenviar.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function change(value: string) {
    setBusy(true);
    try {
      if (!(await assignPortal(id, value))) throw Error();
      refresh();
      setNotice("Responsável atualizado.");
    } catch {
      setNotice("Não foi possível atribuir a solicitação.");
    } finally {
      setBusy(false);
    }
  }
  async function suggest() {
    setBusy(true);
    setNotice("");
    try {
      const reply = await suggestPortal(id, agent || thread!.agents[0]!.id);
      if (!reply) throw Error();
      setSuggestion(reply);
    } catch {
      setNotice(
        "Sem sugestão disponível. Confira o agente, a cota e o provedor.",
      );
    } finally {
      setBusy(false);
    }
  }
  const select =
    "min-w-0 max-w-full rounded-lg border bg-card px-2 py-2 text-xs";
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      <header className="flex items-center gap-2 border-b bg-card p-3 lg:rounded-2xl">
        <button onClick={back} aria-label="Voltar à caixa de entrada">
          <ArrowLeft size={18} />
        </button>
        <Headset className="shrink-0 text-brand-text" size={20} />
        <div className="min-w-0 flex-1">
          <strong className="block truncate">{row.name}</strong>
          <p className="truncate text-xs text-text-2">
            Portal do cliente · {portalOrigin(row.title)} ·{" "}
            {portalStates[row.status]}
          </p>
        </div>
        <a
          href={"/atendimento-portal?solicitacao=" + id}
          className="flex items-center gap-2 p-2 text-xs font-semibold"
          aria-label="Gerenciar solicitação"
        >
          <Settings2 size={18} />
          <span className="hidden md:inline">Gerenciar</span>
        </a>
      </header>
      <div className={chatSurface}>
        <div className="relative flex-1 space-y-3 overflow-y-auto p-3 md:p-5">
          <div className="mx-auto w-fit max-w-full rounded-xl border bg-card p-3 text-center text-sm font-semibold [overflow-wrap:anywhere]">
            {row.serviceName && <p className="mb-1 text-xs text-brand-text">Serviço · {row.serviceName}</p>}
            {row.title}
          </div>
          {!thread && !notice && <p role="status">Carregando mensagens…</p>}
          {thread?.messages.map((m) => (
            <article
              key={m.id}
              className={
                "w-fit max-w-[88%] rounded-2xl border px-3 py-2 text-sm shadow-sm [overflow-wrap:anywhere] " +
                (m.author === "customer" ? "bg-card" : "ml-auto bg-brand-tint")
              }
            >
              <strong className="text-xs text-brand-text">
                {m.author === "customer" ? row.name : "Equipe"}
              </strong>
              <p className="whitespace-pre-wrap">{m.body}</p>
              {m.attachmentName && (
                <a
                  className="block underline"
                  href={"/atendimento-portal/anexo/" + id + "/" + m.id}
                >
                  <Paperclip className="inline" size={14} /> {m.attachmentName}
                </a>
              )}
              <time className="block text-right text-xs text-text-2">
                {new Date(m.date).toLocaleString("pt-BR", {
                  dateStyle: "short",
                  timeStyle: "short",
                })}
              </time>
            </article>
          ))}
          <div ref={end} />
        </div>
      </div>
      {notice && (
        <p role="status" className="bg-card px-3 py-1 text-xs">
          {notice}
        </p>
      )}
      {thread?.canWrite && (
        <form
          onSubmit={submit}
          className="max-h-[48%] shrink-0 space-y-2 overflow-y-auto rounded-2xl border bg-card p-3"
        >
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Responsável"
              disabled={busy}
              className={select}
              value={row.assigneeId ?? ""}
              onChange={(e) => change(e.target.value)}
            >
              <option value="">Sem responsável</option>
              {thread.operators.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
            <select
              key={row.status}
              aria-label="Situação"
              name="status"
              className={select}
              defaultValue={row.status}
            >
              {Object.entries(portalStates).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          {thread.agents.length > 0 &&
            !suggestion &&
            row.status !== "resolved" && (
              <details className="text-xs">
                <summary className="cursor-pointer font-semibold text-brand-text">
                  <Sparkles size={14} className="inline" /> Sugerir com IA
                </summary>
                <p className="my-2">
                  O agente receberá o assunto e até oito mensagens, sem anexos.
                  Revise antes de enviar.
                </p>
                <select
                  className={select}
                  aria-label="Agente de IA"
                  onChange={(e) => setAgent(e.target.value)}
                  value={agent || thread.agents[0]?.id}
                >
                  {thread.agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>{" "}
                <Button type="button" disabled={busy} onClick={suggest}>
                  Gerar sugestão
                </Button>
              </details>
            )}
          {suggestion && (
            <div className="rounded-xl bg-subtle p-2 text-sm">
              <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
                {suggestion}
              </p>
              <button
                type="button"
                className="mr-4 font-semibold text-brand-text"
                onClick={() => {
                  setDraft((d) => [d, suggestion].filter(Boolean).join("\n"));
                  setSuggestion("");
                }}
              >
                Inserir sugestão
              </button>
              <button type="button" onClick={() => setSuggestion("")}>
                Descartar
              </button>
            </div>
          )}
          <textarea
            name="body"
            value={draft}
            readOnly={busy}
            onChange={(e) => setDraft(e.target.value)}
            rows={2}
            maxLength={6000}
            aria-label="Resposta no portal"
            placeholder="Responder pelo portal…"
            className="w-full resize-none rounded-lg border bg-background p-2 text-sm"
          />
          <div className="flex items-center justify-between gap-2">
            <label className="min-w-0 cursor-pointer truncate rounded-lg p-1 text-xs focus-within:ring-2">
              <Paperclip className="inline" size={16} />{" "}
              {file || "Anexo · até 750 KB"}
              <input
                type="file"
                name="attachment"
                className="sr-only"
                accept=".png,.jpg,.jpeg,.webp,.txt,.pdf"
                onChange={(e) => setFile(e.target.files?.[0]?.name ?? "")}
              />
            </label>
            <Button type="submit" disabled={busy}>
              {draft.trim() || file ? (
                <>
                  <Send size={15} /> Enviar
                </>
              ) : (
                "Atualizar"
              )}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
