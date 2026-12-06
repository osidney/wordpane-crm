"use client";

import { CalendarClock, FileText, Mail, Paperclip, Pencil, Reply, ReplyAll, Send, X, Forward } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ConversationDialog } from "@/components/inbox/conversation-dialog";
import { Button } from "@/components/ui/button";
import { attachmentLimit, type MailAttachment } from "@/lib/mailbox";
import { mailboxFetch } from "./api";
import styles from "./composer.module.css";

const displays = {
  new: { title: "Escrever e-mail", icon: Mail },
  reply: { title: "Responder e-mail", icon: Reply },
  all: { title: "Responder a todos", icon: ReplyAll },
  forward: { title: "Encaminhar e-mail", icon: Forward },
  draft: { title: "Editar rascunho", icon: Pencil },
} as const;

export type MailComposerForm = {
  kind: keyof typeof displays;
  id: string;
  mailbox: string;
  reply?: string;
  prospect?: string;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
  due: string;
};

function readAttachment(file: File): Promise<MailAttachment> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Não foi possível ler o anexo."));
    reader.onload = () => resolve({ name: file.name, data: String(reader.result).split(",")[1] ?? "" });
    reader.readAsDataURL(file);
  });
}

const splitAddresses = (value: string) => value.split(/[,;\n]+/).map(address => address.trim()).filter(Boolean);

export function MailComposer({ initial, boxes, close, saved }: {
  initial: MailComposerForm;
  boxes: readonly { id: string; name: string; email: string }[];
  close: () => void;
  saved: (text: string) => void;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState(initial);
  const [files, setFiles] = useState<File[]>([]);
  const [showCopies, setShowCopies] = useState(Boolean(initial.cc || initial.bcc));
  const [showSchedule, setShowSchedule] = useState(Boolean(initial.due));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const display = displays[initial.kind];

  useEffect(() => { dialog.current?.showModal(); }, []);

  function field(key: "to" | "cc" | "bcc" | "subject" | "body" | "mailbox" | "due", value: string) {
    setForm(current => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const mode = submitter?.value === "draft" ? "draft" : "send";
    try {
      if (files.length > 10) throw new Error("Selecione até 10 arquivos.");
      if (files.reduce((sum, file) => sum + file.size, 0) > attachmentLimit)
        throw new Error("Os anexos somados podem ter até 4 MB.");
      const attachments = await Promise.all(files.map(readAttachment));
      await mailboxFetch("/api/mailbox", {
        action: "compose",
        message: {
          id: form.id, mailbox: form.mailbox, reply: form.reply, prospect: form.prospect, mode,
          subject: form.subject, body: form.body, to: splitAddresses(form.to),
          cc: splitAddresses(form.cc), bcc: splitAddresses(form.bcc),
          due: form.due ? new Date(form.due).toISOString() : undefined,
          attachments: files.length ? attachments : undefined,
        },
      });
      saved(mode === "draft" ? "Rascunho salvo." : form.due ? "Envio agendado." : "Mensagem na fila de envio.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível salvar o e-mail.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <ConversationDialog
      ref={dialog}
      title={display.title}
      icon={display.icon}
      size="wide"
      closeDisabled={busy}
      onCancel={event => { if (busy) event.preventDefault(); }}
      onClose={close}
      footer={
        <footer className={styles.footer}>
          {error && <p className="mb-3 text-sm text-danger-text" role="alert">{error}</p>}
          <div className={styles.footerActions}>
            <Button type="submit" form={id} value="draft" variant="outline" disabled={busy}>
              <FileText size={15} aria-hidden /> Salvar rascunho
            </Button>
            <Button type="submit" form={id} value="send" disabled={busy}>
              <Send size={15} aria-hidden />
              {busy ? "Processando…" : form.due ? "Agendar envio" : "Enviar e-mail"}
            </Button>
          </div>
        </footer>
      }
    >
      <form id={id} className={styles.form} onSubmit={submit} aria-busy={busy}>
        <div className={styles.envelope}>
          <label className={styles.field}>Enviar de
            <select value={form.mailbox} onChange={event => field("mailbox", event.target.value)} disabled={!!form.reply || busy}>
              {boxes.map(box => <option key={box.id} value={box.id}>{box.name} · {box.email}</option>)}
            </select>
          </label>
          <div className={styles.recipient}>
            <label className={styles.field}>Para
              <input value={form.to} onChange={event => field("to", event.target.value)} placeholder="Separe os endereços por vírgula" disabled={busy} />
            </label>
            <Button type="button" size="sm" variant="outline" disabled={busy}
              aria-expanded={showCopies} aria-controls={id + "-copies"} onClick={() => setShowCopies(value => !value)}>
              Cc e Cco
            </Button>
          </div>
          <div id={id + "-copies"} className={styles.copies} hidden={!showCopies}>
            <label className={styles.field}>Cc
              <input value={form.cc} onChange={event => field("cc", event.target.value)} disabled={busy} />
            </label>
            <label className={styles.field}>Cco
              <input value={form.bcc} onChange={event => field("bcc", event.target.value)} disabled={busy} />
            </label>
          </div>
        </div>
        <div className={styles.editor}>
          <label className={styles.field}>Assunto
            <input value={form.subject} onChange={event => field("subject", event.target.value)} maxLength={250} disabled={busy} />
          </label>
          <label className={styles.field}>Mensagem
            <textarea value={form.body} onChange={event => field("body", event.target.value)} placeholder="Escreva sua mensagem…" rows={6} maxLength={50000} disabled={busy} />
          </label>
        </div>
        <div className={styles.tools}>
          <input ref={filePicker} type="file" multiple hidden onChange={event => {
            setFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }} />
          <Button type="button" size="sm" variant="outline" onClick={() => filePicker.current?.click()} disabled={busy}>
            <Paperclip size={15} aria-hidden /> Anexar arquivos
          </Button>
          <span className={styles.hint}>Até 4 MB no total</span>
          <Button className={styles.schedule} type="button" size="sm" variant="outline" disabled={busy}
            aria-expanded={showSchedule} aria-controls={id + "-schedule"} onClick={() => setShowSchedule(value => !value)}>
            <CalendarClock size={15} aria-hidden /> {form.due ? "Editar agendamento" : "Agendar envio"}
          </Button>
        </div>
        {files.length > 0 && (
          <ul className={styles.files} aria-label="Arquivos selecionados">
            {files.map((file, index) => (
              <li key={index} className={styles.file}>
                <Paperclip size={14} aria-hidden />
                <span>{file.name}</span>
                <Button type="button" size="icon" variant="ghost" className="size-7" aria-label={"Remover " + file.name}
                  disabled={busy} onClick={() => setFiles(current => current.filter((_, position) => position !== index))}>
                  <X size={14} aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div id={id + "-schedule"} className={styles.scheduleField} hidden={!showSchedule}>
          <label className={styles.field}>Data e hora do envio
            <input type="datetime-local" value={form.due} onChange={event => field("due", event.target.value)} disabled={busy} />
          </label>
          {form.due && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => field("due", "")}>Remover horário</Button>}
        </div>
      </form>
    </ConversationDialog>
  );
}
