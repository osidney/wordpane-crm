"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";

import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { request, type Task } from "./model";

export function DeleteTaskDialog({
  task,
  onCancel,
  onDeleted,
}: {
  task: Task;
  onCancel: () => void;
  onDeleted: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await request("/api/tasks/" + encodeURIComponent(task.id), "DELETE", {
        revision: task.revision,
      });
      onDeleted();
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : "Não foi possível excluir a tarefa.",
      );
      setBusy(false);
    }
  }

  return (
    <ConfirmActionDialog
      title="Excluir tarefa?"
      icon={Trash2}
      subject={task.title}
      busy={busy}
      error={error}
      onConfirm={remove}
      onClose={onCancel}
      confirmLabel="Excluir tarefa"
      pendingLabel="Excluindo…"
      cancelLabel="Cancelar"
    >
      A tarefa será excluída permanentemente, junto com seus comentários, anexos
      e eventuais subtarefas.
    </ConfirmActionDialog>
  );
}
