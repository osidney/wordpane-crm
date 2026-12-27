"use client";

import { CheckCircle2, ChevronLeft, Send } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { cn } from "@/lib/utils";
import { chatHeader, chatSurface } from "./chat-layout";
import { SupportPages, SupportStatus } from "./support-controls";
import { SupportError, supportRequest, useSupportFeed, type Thread } from "./support-feed";

export type SupportDraft = { text: string; clientId?: string };
type Props = {
  ticket: string;
  canReply: boolean;
  draft?: SupportDraft;
  setDraft: (draft?: SupportDraft) => void;
  back: () => void;
  reset: () => void;
  refreshList: () => void;
  onClosed: () => void;
};

const stamp = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

function Message({ author, message, createdAt, outbound }: {
  author: string; message: string; createdAt: string; outbound?: boolean;
}) {
  return <article className={cn("w-fit max-w-[90%] rounded-2xl border px-3.5 py-2 text-sm shadow-sm sm:max-w-[78%] [overflow-wrap:anywhere]",
    outbound ? "burbuja-out ml-auto rounded-tr-[5px] border-bubble-out-border bg-bubble-out"
      : "burbuja-in rounded-tl-[5px] border-bubble-in-border bg-bubble-in")}>
    <div className="mb-1 flex flex-wrap items-center justify-between gap-x-4 text-xs">
      <strong className="text-brand-text">{author}</strong>
      <time className="text-text-3" dateTime={createdAt}>{stamp.format(new Date(createdAt))}</time>
    </div>
    <p className="whitespace-pre-wrap">{message}</p>
  </article>;
}

export function SupportThread({ ticket, canReply, draft, setDraft, back, reset, refreshList, onClosed }: Props) {
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<"reply" | "close">();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const request = useRef<AbortController | null>(null);
  const closeId = useRef<string | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const { data, error, refresh } = useSupportFeed<Thread>("?ticket=" + encodeURIComponent(ticket) + "&page=" + page, reset);
  const thread = data?.id === ticket ? data : undefined;
  const writable = canReply && thread?.canReply === true;
  const text = draft?.text ?? "";
  const message = text.trim();
  const last = thread?.replies.at(-1)?.id ?? thread?.id;

  useLayoutEffect(() => {
    const element = scroll.current;
    if (!element || !last) return;
    if (page === 1 && follow.current) element.scrollTop = element.scrollHeight;
  }, [last, page]);
  useEffect(() => () => request.current?.abort(), []);

  async function submit() {
    if (!writable || !confirm || busy || (confirm === "reply" && !message)) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setFailure("");
    try {
      // Repetir a mesma tentativa deve devolver o resultado original, sem duplicar a resposta.
      const clientId = (confirm === "reply" ? draft?.clientId : closeId.current) ?? crypto.randomUUID();
      if (confirm === "reply") setDraft({ text, clientId });
      else closeId.current = clientId;
      const result = await supportRequest<{ ok: boolean }>("", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: confirm, ticket, clientId, message: confirm === "reply" ? message : undefined }),
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
      });
      if (controller.signal.aborted) return;
      if (result.ok !== true) throw new SupportError(false);
      setDraft();
      setConfirm(undefined);
      if (confirm === "close") onClosed();
      else {
        follow.current = true;
        if (page === 1) refresh();
        else setPage(1);
        refreshList();
      }
    } catch (reason) {
      if (controller.signal.aborted) return;
      if (reason instanceof SupportError && reason.unavailable) reset();
      else setFailure(reason instanceof SupportError ? reason.message : "Não foi possível confirmar a operação. Tente novamente.");
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <>
      <header className={chatHeader}>
        <Button variant="ghost" size="icon" onClick={back} aria-label="Voltar aos chamados"><ChevronLeft size={18} /></Button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">{thread?.company ?? "Chamado"}</h2>
          {thread && <SupportStatus status={thread.status} />}
        </div>
        {writable && <Button size="sm" variant="outline" aria-haspopup="dialog" onClick={() => setConfirm("close")}>
          <CheckCircle2 size={15} aria-hidden /> Encerrar
        </Button>}
      </header>
      <div className={chatSurface}>
        {thread && <h3 className="border-b bg-card px-4 py-2 text-sm font-semibold [overflow-wrap:anywhere]">{thread.title}</h3>}
        {(error || (data && !thread)) && <p role="alert" className="m-4 rounded-xl bg-card p-4 text-center text-sm text-danger-text">
          {error ?? "Chamado indisponível."} <button onClick={refresh} className="underline">Tentar de novo</button>
        </p>}
        {!data && !error && <p role="status" className="m-4 text-center text-sm text-text-2">Carregando chamado…</p>}
        {thread && <>
          <div ref={scroll} role="log" aria-label="Histórico do chamado"
            className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-3 md:px-6"
            onScroll={event => {
              const element = event.currentTarget;
              follow.current = element.scrollHeight - element.scrollTop - element.clientHeight < 40;
            }}>
            {page * 50 >= thread.total && <Message author={thread.company} message={thread.message} createdAt={thread.createdAt} />}
            {thread.replies.map(reply => <Message key={reply.id} {...reply} outbound={reply.author.endsWith("Equipe WordPane")} />)}
          </div>
          <SupportPages replies page={thread.page} total={thread.total}
            onChange={next => { follow.current = true; setPage(next); }} />
          {writable ? (
            <form className="crm-mobile-editor m-2 rounded-2xl border bg-card p-2 shadow-sm sm:m-3"
              onSubmit={event => { event.preventDefault(); if (message) setConfirm("reply"); }}>
              <div className="flex items-end gap-2">
                <textarea rows={2} value={text} maxLength={6000} readOnly={busy} onChange={event => setDraft({ text: event.target.value })}
                  className="min-w-0 flex-1 resize-none rounded-lg bg-transparent px-2 py-1 text-sm focus-visible:outline-ring"
                  aria-label={"Responder a " + thread.company} placeholder="Responder na área de clientes…" />
                <Button size="icon" type="submit" aria-label="Enviar resposta" aria-haspopup="dialog"
                  className="size-10 shrink-0 rounded-xl" disabled={!message || busy}><Send size={18} /></Button>
              </div>
              {text.length >= 5500 && <p className="pr-2 text-right text-xs text-text-2">{text.length} de 6.000 caracteres</p>}
            </form>
          ) : <p className="bg-card p-3 text-center text-sm text-text-2">Este chamado está disponível apenas para consulta.</p>}
          {confirm && writable && (
            <ConfirmActionDialog title={confirm === "reply" ? "Enviar resposta?" : "Encerrar chamado?"}
              icon={confirm === "reply" ? Send : CheckCircle2} subject={thread.company + " · " + thread.title}
              confirmLabel={confirm === "reply" ? "Enviar resposta" : "Encerrar chamado"}
              confirmVariant={confirm === "reply" ? "default" : "destructive"}
              error={failure} busy={busy} onClose={() => { setConfirm(undefined); setFailure(""); }} onConfirm={submit}>
              {confirm === "reply" ? (
                <>
                  A empresa verá a resposta na área de clientes.
                  <span className="mt-2 block max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg bg-secondary p-3 text-sm [overflow-wrap:anywhere]">
                    {message}
                  </span>
                </>
              ) : "O chamado sairá da fila de atendimento." + (message ? " O rascunho será descartado sem envio." : "")}
            </ConfirmActionDialog>
          )}
        </>}
      </div>
    </>
  );
}
