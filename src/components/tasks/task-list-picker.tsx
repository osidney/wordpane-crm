"use client";
import { useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { FolderPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useData } from "@/components/prospecting/common";
import { request, type TaskList } from "./model";
import s from "./tasks.module.css";

export function TaskListPicker({ label, value, onChange, filter = false, inherited = false, disabled = false }: {
  label: string; value: string; onChange: (id: string) => void; filter?: boolean; inherited?: boolean; disabled?: boolean;
}) {
  const [creating, setCreating] = useState(false), [name, setName] = useState("");
  const [version, refresh] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const { data, error: loadError } = useData<{ lists: TaskList[] }>("/api/tasks/lists", version);
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  function openDialog(node: HTMLDialogElement | null) {
    dialog.current = node;
    if (node && !node.open) node.showModal();
  }
  function close() {
    dialog.current?.close();
  }
  async function create() {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const { list } = await request<{list:TaskList}>("/api/tasks/lists", "POST", {name: name.trim()});
      refresh(v => v + 1);
      onChange(list.id);
      setName("");
      close();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <div className={s.listPicker}>
    <div className={s.listPickerRow}>
      <label>{label}
        <select aria-label={label} value={value} disabled={disabled || busy || !data} onChange={e => onChange(e.target.value)}>
          {filter && <option value="">Todas as listas</option>}
          <option value={filter ? "none" : ""}>{inherited ? "Usar a lista da tarefa principal" : "Sem lista"}</option>
          {data?.lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </label>
      <Button type="button" size="sm" variant="outline" disabled={disabled || busy} aria-label="Criar lista" title="Criar lista"
        aria-haspopup="dialog" aria-expanded={creating} onClick={() => {setCreating(true);setName("");setError("");}}><FolderPlus size={16}/></Button>
    </div>
    {creating && createPortal(
      <dialog ref={openDialog} aria-labelledby={titleId} className={s.listDialog}
        onClose={() => setCreating(false)} onCancel={event => {if (busy) event.preventDefault();}}>
        <h2 id={titleId}><FolderPlus size={19} aria-hidden />Criar lista</h2>
        <label>Nome da nova lista
          <input autoFocus maxLength={80} disabled={busy} value={name} placeholder="Ex.: Trabalho"
            onChange={e => setName(e.target.value)}
            onKeyDown={e => {if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void create(); }}} />
        </label>
        {error && <small role="alert">{error}</small>}
        <div className={s.listDialogActions}>
          <Button type="button" variant="outline" disabled={busy} onClick={close}>Cancelar</Button>
          <Button type="button" disabled={!name.trim() || busy} onClick={() => void create()}>{busy ? "Criando…" : "Criar"}</Button>
        </div>
      </dialog>, document.body)}
    {loadError && <small role="alert">{loadError} <button type="button" onClick={() => refresh(v => v + 1)}>Tentar novamente</button></small>}
  </div>;
}
