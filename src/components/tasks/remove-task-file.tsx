"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Trash2 } from "lucide-react";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { request, type TaskDetail } from "./model";
import s from "./task-files.module.css";

export function RemoveTaskFile({ file, onRemoved, inPreview }: {
  file: TaskDetail["attachments"][number];
  onRemoved: (id: string) => void;
  inPreview?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!file.canRemove) return null;

  async function remove() {
    setBusy(true);
    setError("");
    try {
      await request(file.url, "DELETE");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível remover o anexo.");
      setBusy(false);
      return;
    }
    setOpen(false);
    onRemoved(file.id);
  }

  return (
    <>
      <button type="button" className={s.remove} title="Remover anexo" aria-haspopup="dialog"
        aria-label={inPreview ? "Remover anexo" : "Remover anexo " + file.name}
        onClick={() => { setError(""); setOpen(true); }}>
        <Trash2 size={16} aria-hidden />
        {inPreview && <span>Remover anexo</span>}
      </button>
      {open && createPortal(
        <ConfirmActionDialog title="Remover anexo?" icon={Trash2} subject={file.name}
          confirmLabel="Remover anexo" pendingLabel="Removendo…" cancelLabel="Cancelar"
          busy={busy} error={error} onClose={() => setOpen(false)} onConfirm={remove}>
          {file.commentId
            ? "O arquivo será excluído da tarefa e do comentário para todos. O comentário ficará no histórico."
            : "O arquivo será excluído da tarefa para todos. Essa ação não pode ser desfeita."}
        </ConfirmActionDialog>,
        document.body,
      )}
    </>
  );
}
