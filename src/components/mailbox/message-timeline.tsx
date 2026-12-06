"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronDown, MessagesSquare, Reply } from "lucide-react";
import { Button } from "@/components/ui/button";
import styles from "./mailbox.module.css";

export type MailMessage = {
  id: string;
  replyToId: string | null;
  subject: string;
  sender: string;
  createdAt: string;
  body: string;
  hasHtml: boolean;
  outgoing: boolean;
  state: string;
  error: string | null;
  recipients: { to: string[]; cc: string[]; bcc?: string[] };
  attachments: { name: string; index: number }[];
  due: string | null;
};

const states: Record<string, string> = {
  received: "Recebido",
  draft: "Rascunho",
  queued: "Na fila",
  sending: "Enviando",
  sent: "Aceito pelo SMTP",
  failed: "Falhou",
  uncertain: "Envio a confirmar",
  cancelled: "Cancelado",
};
const formatter = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

export function MessageTimeline({ messages, initialMessage, children }: {
  messages: MailMessage[];
  initialMessage?: string;
  children: (message: MailMessage) => ReactNode;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const lastOpenedLink = useRef<string | undefined>(undefined);
  const target = initialMessage && messages.some(message => message.id === initialMessage) ? initialMessage : undefined;
  const defaultOpen = target ?? messages.at(-1)?.id;
  const isOpen = (id: string) => expanded[id] ?? id === defaultOpen;
  const allOpen = messages.every(message => isOpen(message.id));
  const byId = new Map(messages.map(message => [message.id, message] as const));

  useEffect(() => {
    if (!target || lastOpenedLink.current === target) return;
    lastOpenedLink.current = target;
    document.getElementById("mail-" + target)?.scrollIntoView({ block: "nearest" });
  }, [target]);

  function openRelated(id: string) {
    setExpanded(current => ({ ...current, [id]: true }));
    const trigger = document.getElementById("mail-toggle-" + id);
    trigger?.focus({ preventScroll: true });
    trigger?.scrollIntoView({ block: "nearest" });
  }

  if (!messages.length) return null;
  return (
    <section className={styles.history} aria-labelledby="mail-history-title">
      <header className={styles.historyHead}>
        <div className={styles.historyTitle}>
          <span><MessagesSquare size={17} aria-hidden /></span>
          <div>
            <h3 id="mail-history-title">Histórico da conversa</h3>
            <p>{messages.length === 1 ? "1 mensagem" : `${messages.length} mensagens · da mais antiga à mais recente`}</p>
          </div>
        </div>
        {messages.length > 1 && (
          <Button size="sm" variant="outline"
            onClick={() => setExpanded(Object.fromEntries(messages.map(message => [message.id, !allOpen])))}>
            {allOpen ? "Recolher todas" : "Expandir todas"}
          </Button>
        )}
      </header>
      <ol className={styles.timeline}>
        {messages.map(message => {
          const open = isOpen(message.id);
          const expandedId = "mail-content-" + message.id;
          const sender = message.sender || "Remetente indisponível";
          const stamp = formatter.format(new Date(message.createdAt));
          const parent = message.replyToId ? byId.get(message.replyToId) : undefined;
          const Direction = message.outgoing ? ArrowUpRight : ArrowDownLeft;
          const preview = message.body.trim().replace(/\s+/g, " ").slice(0, 180);
          return (
            <li key={message.id} className={styles.timelineEntry}>
              <article id={"mail-" + message.id} className={styles.message} data-open={open} data-outgoing={message.outgoing}>
                <button
                  type="button"
                  id={"mail-toggle-" + message.id}
                  className={styles.messageToggle}
                  aria-expanded={open}
                  aria-controls={expandedId}
                  onClick={() => setExpanded(current => ({ ...current, [message.id]: !open }))}
                >
                  <span className={styles.direction}><Direction size={17} aria-hidden /></span>
                  <span className={styles.messageIdentity}>
                    <strong>{sender}</strong>
                    {!open && preview && <span className={styles.messagePreview}>{preview}</span>}
                  </span>
                  <time className={styles.messageDate} dateTime={message.createdAt}>{stamp}</time>
                  <span className={styles.status} data-state={message.state}>{states[message.state]}</span>
                  <ChevronDown className={styles.messageChevron} size={17} aria-hidden />
                </button>
                {parent && (
                  <button type="button" className={styles.replyLink} onClick={() => openRelated(parent.id)}>
                    <Reply size={14} aria-hidden />
                    <span>Em resposta a {parent.sender || "mensagem anterior"}</span>
                    <time dateTime={parent.createdAt}>{formatter.format(new Date(parent.createdAt))}</time>
                  </button>
                )}
                <div id={expandedId} className={styles.messageContent} hidden={!open}>
                  {open && children(message)}
                </div>
              </article>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
