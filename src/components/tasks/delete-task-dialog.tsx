"use client";

import { useId, useState } from "react";
import { Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useModalDialog } from "@/components/ui/crm-dialog";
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
  const dialog = useModalDialog();
  const title = useId();
  const description = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await request("/api/tasks/" + encodeURIComponent(task.id), "DELETE", { revision: task.revision });
      onDeleted();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível excluir a tarefa.");
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby={title}
      aria-describedby={description}
      role="alertdialog"
      className="m-auto max-h-[88dvh] w-[calc(100%-2rem)] max-w-md overflow-hidden rounded-2xl border bg-card p-0 text-foreground shadow-xl open:flex open:flex-col backdrop:bg-overlay"
      onCancel={event => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <header className="flex shrink-0 items-center gap-3 border-b px-4 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-danger-tint text-danger-text">
          <Trash2 size={18} aria-hidden />
        </span>
        <h2 id={title} className="min-w-0 flex-1 text-base font-semibold tracking-tight">Excluir tarefa?</h2>
        <Button type="button" variant="outline" size="icon" className="size-8 shrink-0" aria-label="Fechar janela" disabled={busy} onClick={onCancel}>
          <X size={16} aria-hidden />
        </Button>
      </header>
      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 py-3">
        <p id={description} className="break-words text-sm text-text-2">
          <strong className="text-foreground">{task.title}</strong> será excluída permanentemente,
          junto com seus comentários, anexos e eventuais subtarefas.
        </p>
        {error && <p role="alert" className="mt-3 text-sm text-danger-text">{error}</p>}
      </div>
      <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t bg-subtle px-4 py-3">
        <Button type="button" variant="outline" autoFocus onClick={onCancel} disabled={busy}>Cancelar</Button>
        <Button type="button" variant="destructive" onClick={remove} disabled={busy}>
          {busy ? "Excluindo…" : "Excluir tarefa"}
        </Button>
      </footer>
    </dialog>
  );
}
