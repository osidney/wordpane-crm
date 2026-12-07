"use client";

import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import type { MessageDto } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { WhatsAppTextarea } from "@/components/ui/whatsapp-textarea";

export function SentMessageDialog({ message, editing, onClose, onSaved }: {
  message: MessageDto;
  editing: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [text, setText] = useState(message.text ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/conversations/${message.conversationId}/messages/${message.id}`, {
        method: editing ? "PATCH" : "DELETE",
        ...(editing && { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setError(data?.error?.message ?? "Não foi possível alterar a mensagem.");
        return;
      }
      onSaved();
    } catch {
      setError("Não foi possível confirmar a alteração. Verifique a conexão.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <CrmDialog
      title={editing ? "Editar mensagem" : "Apagar para todos?"}
      icon={editing ? Pencil : Trash2}
      onClose={onClose}
      busy={busy}
      footer={
      <>
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
        <Button type="button" variant={editing ? "default" : "destructive"} disabled={busy || (editing && (!text.trim() || text.trim() === message.text))} onClick={submit}>
          {busy ? "Aguarde…" : editing ? "Salvar alteração" : "Apagar para todos"}
        </Button>
      </>
      }
    >
      {editing ? <WhatsAppTextarea label="Texto da mensagem" rows={4} maxLength={4096} value={text} onValueChange={setText} disabled={busy} /> :
        <p className="text-sm text-text-2">A mensagem será apagada da conversa no WhatsApp do cliente.</p>}
      {error && <p role="alert" className="mt-3 text-sm text-danger-text">{error}</p>}
    </CrmDialog>
  );
}
