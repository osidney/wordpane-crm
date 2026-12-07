"use client";

import { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { WhatsAppTextarea } from "@/components/ui/whatsapp-textarea";
import { proposalWhatsAppMessageLimit } from "@/lib/proposals";

export function ProposalWhatsAppMessage({ title, busy, onClose, onSend }: {
  title: string;
  busy: boolean;
  onClose: () => void;
  onSend: (message: string) => Promise<void>;
}) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit() {
    if (busy) return;
    setError("");
    try {
      await onSend(message.trim());
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível enviar a proposta.");
    }
  }

  return (
    <CrmDialog
      title="Enviar proposta pelo WhatsApp"
      description={title}
      icon={Send}
      onClose={onClose}
      busy={busy}
      footer={<>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
        <Button type="button" disabled={busy} onClick={() => void submit()}>
          <Send aria-hidden size={15} />
          {busy ? "Enviando…" : "Enviar proposta"}
        </Button>
      </>}
    >
      <WhatsAppTextarea
        label="Mensagem adicional (opcional)"
        value={message}
        onValueChange={setMessage}
        placeholder="Olá! Preparei uma proposta para você."
        maxLength={proposalWhatsAppMessageLimit}
        disabled={busy}
        rows={4}
      />
      <p className="mt-2 text-xs text-text-3">O envio inclui o título, o valor e os links da proposta e do PDF.</p>
      {error && <p role="alert" className="mt-3 text-sm text-danger-text">{error}</p>}
    </CrmDialog>
  );
}
