"use client";

import { useEffect, useRef, useState } from "react";
import type { MessageDto } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export function SentMessageDialog({ message, editing, onClose, onSaved }: {
  message: MessageDto;
  editing: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState(message.text ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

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
    <dialog ref={dialog} aria-labelledby="sent-message-title" onCancel={e => {
      e.preventDefault();
      if (!busy) onClose();
    }} className="fixed inset-0 m-auto w-[min(92vw,28rem)] rounded-2xl border bg-card p-5 text-card-foreground shadow-xl backdrop:bg-overlay">
      <h2 id="sent-message-title" className="mb-3 font-semibold">{editing ? "Editar mensagem" : "Apagar para todos?"}</h2>
      {editing ? <Textarea aria-label="Texto da mensagem" rows={4} maxLength={4096} value={text} onChange={e => setText(e.target.value)} /> :
        <p className="text-sm text-text-2">A mensagem será apagada da conversa no WhatsApp do cliente.</p>}
      {error && <p role="alert" className="mt-3 text-sm text-danger-text">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
        <Button type="button" variant={editing ? "default" : "destructive"} disabled={busy || (editing && (!text.trim() || text.trim() === message.text))} onClick={submit}>
          {busy ? "Aguarde…" : editing ? "Salvar alteração" : "Apagar para todos"}
        </Button>
      </div>
    </dialog>
  );
}
