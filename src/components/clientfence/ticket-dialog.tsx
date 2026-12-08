"use client";

import { useState, type FormEvent } from "react";
import { ExternalLink, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { formFieldClass } from "@/components/ui/form-field";
import type { MessageDto } from "@/lib/types";
import { WORDPANE_CLIENT_AREA } from "@/lib/clientfence-label";

export function TicketDialog({ conversationId, message, onClose, onDraft }: {
  conversationId: string; message: MessageDto; onClose: () => void; onDraft?: (value: string) => void;
}) {
  const text = message.text?.trim() || "O cliente enviou uma mensagem de mídia nesta conversa.";
  const [subject, setSubject] = useState(message.text?.trim().replace(/\s+/g, " ").slice(0, 120) || "Solicitação de atendimento");
  const [description, setDescription] = useState(text.slice(0, 45000));
  const [ticket, setTicket] = useState<{ id: number; url: string }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || ticket || !subject.trim() || !description.trim()) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/conversations/" + encodeURIComponent(conversationId) + "/clientfence-tickets", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageId: message.id, subject, description }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message ?? "Não foi possível abrir o ticket.");
      setTicket(result);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível abrir o ticket.");
    } finally {
      setBusy(false);
    }
  }

  return <CrmDialog title={ticket ? "Ticket aberto" : "Converter mensagem em ticket"} description={WORDPANE_CLIENT_AREA}
    icon={Ticket} busy={busy} onClose={onClose} footer={<>
      <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{ticket ? "Fechar" : "Cancelar"}</Button>
      {ticket ? onDraft && <Button type="button" onClick={() => {
        onClose();
        onDraft("Acompanhe seu ticket #" + ticket.id + " na " + WORDPANE_CLIENT_AREA + ":\n" + ticket.url);
      }}>Inserir link na resposta</Button> :
        <Button type="submit" form="fence-ticket-form" disabled={busy || !subject.trim() || !description.trim()}>{busy ? "Abrindo…" : "Abrir ticket"}</Button>}
    </>}>
    {ticket ? <div className="grid gap-2 rounded-xl border bg-brand-tint p-4">
      <strong>Ticket #{ticket.id}</strong>
      <p className="break-words text-sm">{subject}</p>
      <a href={ticket.url} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-medium text-brand-text underline">
        <ExternalLink size={15} aria-hidden/> Abrir no portal
      </a>
    </div> : <form id="fence-ticket-form" onSubmit={submit} className="grid gap-3">
      <label className="grid gap-1.5 text-sm font-medium">Título do ticket
        <input className={formFieldClass} value={subject} maxLength={120} required data-dialog-autofocus disabled={busy}
          onChange={event => setSubject(event.target.value)}/>
      </label>
      <label className="grid gap-1.5 text-sm font-medium">Descrição
        <textarea className={formFieldClass} value={description} rows={7} maxLength={45000} required disabled={busy}
          onChange={event => setDescription(event.target.value)}/>
      </label>
      {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
    </form>}
  </CrmDialog>;
}
