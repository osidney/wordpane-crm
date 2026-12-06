"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const description = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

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
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border bg-card p-5 text-foreground shadow-xl backdrop:bg-overlay"
      onCancel={event => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <h2 id={title} className="flex items-center gap-2 text-base font-semibold">
        <Trash2 size={17} className="text-destructive" aria-hidden />
        Excluir tarefa?
      </h2>
      <p id={description} className="mt-3 break-words text-sm text-text-2">
        <strong className="text-foreground">{task.title}</strong> será excluída permanentemente,
        junto com seus comentários, anexos e eventuais subtarefas.
      </p>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <footer className="mt-5 flex flex-wrap justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" autoFocus onClick={onCancel} disabled={busy}>Cancelar</Button>
        <Button type="button" variant="destructive" onClick={remove} disabled={busy}>
          {busy ? "Excluindo…" : "Excluir tarefa"}
        </Button>
      </footer>
    </dialog>
  );
}
