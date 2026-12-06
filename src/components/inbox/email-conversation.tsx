"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, RefreshCw, Send, Trash2 } from "lucide-react";
import { ContactAvatar } from "@/components/avatar";
import type { ZernioMessage, ZernioThread } from "@/lib/zernio-inbox";
import type { MessageDto } from "@/lib/types";
import { DeleteConversationDialog } from "./delete-conversation-dialog";
import { AvatarChannel } from "./avatar-channel";
import { MessageThread } from "./message-thread";
import { chatHeader, chatSurface } from "./chat-layout";

// Só referências de caracteres são entregues ao decodificador. O corpo continua texto React.
function emailText(value: string) {
  if (!value.includes("&") || typeof document === "undefined") return value;
  const decoder = document.createElement("textarea");
  return value.replace(/&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);/gi, entity => {
    decoder.innerHTML = entity;
    return decoder.value;
  });
}

type Props = {
  accountId:string;
  thread: ZernioThread;
  items?: ZernioMessage[];
  recipient?: string;
  draft: string;
  sending: boolean;
  notice: string;
  error?: string;
  onDraft: (value: string) => void;
  onRefresh: () => void;
  onBack?: () => void;
  notes?:React.ReactNode;
  agendaAction?:React.ReactNode;
  actions?: React.ReactNode;
  onDelete?: () => Promise<string | null>;
  onSend: () => void;
};

export function EmailConversation({ accountId, thread, items, recipient, draft, sending, notice, error,
  onDraft, onRefresh, onBack, onSend, onDelete, actions, notes, agendaAction }: Props) {
  const params = useSearchParams();
  const messageId = params.get("emailAccount") === accountId && params.get("emailThread") === thread.id ? params.get("emailMessage") : null;
  const jump = useMemo(()=>messageId?{messageId,nonce:0}:null,[messageId]);
  const [confirming, setConfirming] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (!draft && input.current) input.current.style.height = "auto"; }, [draft]);
  const messages = useMemo(() => (items ?? []).map((m): MessageDto => ({
    id: m.id, conversationId: thread.id, direction: m.outgoing ? "out" : "in",
    type: "text", text: emailText(m.text), createdAt: m.time, status: "sent", origin: "operator",
    error: null, aiGenerated: false, media: null, quotable: false, replyTo: null,
  })), [items, thread.id]);
  const sendable = Boolean(draft.trim() && recipient && !sending && !error);
  return (
    <section aria-label="Conversa de e-mail" className="flex min-h-0 min-w-0 flex-1 flex-col lg:gap-[var(--hueco)]">
      <header className={chatHeader}>
        {onBack && <button onClick={onBack} aria-label="Voltar para as conversas" className="rounded-md p-1.5 text-text-2 hover:bg-accent md:hidden"><ChevronLeft size={20}/></button>}
        <div className="flex min-w-0 flex-1 items-center gap-3 p-1">
          <AvatarChannel channel="email">
            <ContactAvatar name={thread.name} seed={thread.id} src={thread.picture} />
          </AvatarChannel>
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 text-[15px] font-bold lg:text-[18px] lg:font-semibold"><span className="truncate">{thread.name}</span></h2>
            <p className="break-words text-xs text-text-2">{emailText(thread.subject ?? "")}</p>
          </div>
        </div>
        {actions}
        <button onClick={onRefresh} aria-label="Atualizar conversa" title="Atualizar conversa" className="shrink-0 rounded-full border border-border-strong p-1.5 text-text-3 hover:text-foreground"><RefreshCw size={16}/></button>
        {onDelete && <button type="button" onClick={() => setConfirming(true)} disabled={sending}
          aria-label="Excluir conversa" title="Excluir conversa" className="shrink-0 rounded-full border border-border-strong p-1.5 text-text-3 hover:text-danger-text"><Trash2 size={16}/></button>}
      </header>
      {confirming && onDelete && <DeleteConversationDialog email contactName={thread.name} onCancel={() => setConfirming(false)} onConfirm={onDelete}/>}
      <div className={chatSurface}>
        {(error || !items || !items.length) && <p role="status" className="px-4 pt-3 text-center text-sm text-text-2">{error || (items ? "Sem mensagens disponíveis." : "Carregando mensagens…")}</p>}
        <MessageThread irA={jump} emailSource={{accountId,thread:thread.id,proof:thread.proof}} messages={messages} contactName={thread.name} senderLabels={items && Object.fromEntries(items.map(m=>[m.id,m.sender]))}/>
        {notes}
        <form className="shrink-0 border-t bg-background px-3 py-2.5 md:px-[18px]" onSubmit={e=>{e.preventDefault(); if(sendable) onSend();}}>
          {recipient && <p className="mb-1.5 truncate text-xs text-text-3" title={recipient}>Responder para {recipient}</p>}
          <div className="rounded-xl border border-border bg-card p-2.5 shadow-sm focus-within:border-brand">
            <textarea ref={input} rows={1} aria-label={`Resposta para ${thread.name}`} placeholder="Escreva uma mensagem…" maxLength={10000}
                className="block min-h-11 max-h-[120px] w-full resize-none bg-transparent px-1 text-sm leading-relaxed outline-none placeholder:text-text-3"
                disabled={sending} value={draft} onChange={e=>{onDraft(e.target.value); e.target.style.height="auto"; e.target.style.height=Math.min(e.target.scrollHeight,120)+"px";}}
                onKeyDown={e=>{if(e.key==="Enter" && !e.shiftKey && !e.nativeEvent.isComposing){e.preventDefault(); e.currentTarget.form?.requestSubmit();}}}/>
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-border pt-1.5">
              {agendaAction}
              <button type="submit" disabled={!sendable} aria-label="Enviar resposta" className="ml-auto inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-40">
                <Send aria-hidden="true" size={16} strokeWidth={1.8} />
                {sending ? "Enviando…" : "Enviar resposta"}
              </button>
            </div>
          </div>
          {notice && <p role="status" className="mt-1 text-xs text-text-2">{notice}</p>}
          {items && !recipient && <p className="mt-1 text-xs text-text-2">Não há um destinatário individual identificado neste tópico.</p>}
        </form>
      </div>
    </section>
  );
}
