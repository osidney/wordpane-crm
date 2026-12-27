"use client";
import { useState, useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { FolderPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Input } from "@/components/ui/input";
import { useData } from "@/components/prospecting/common";
import { request, type TaskList } from "./model";
import s from "./tasks.module.css";

export function TaskListPicker({ label, value, onChange, filter = false, inherited = false, disabled = false, onLists, children }: {
  label: string; value: string; onChange: (id: string) => void; filter?: boolean; inherited?: boolean; disabled?: boolean; onLists?: (lists: TaskList[])=>void;
  children?: ReactNode;
}) {
  const [creating, setCreating] = useState(false), [name, setName] = useState("");
  const [version, refresh] = useState(0), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const { data, error: loadError } = useData<{ lists: TaskList[] }>("/api/tasks/lists", version);
  useEffect(()=>{if(data) onLists?.(data.lists)},[data,onLists]);
  const close = () => setCreating(false);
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
        <select aria-label={label} value={value} disabled={disabled || busy || !data}
          title={data?.lists.find((list) => list.id === value)?.name ?? (filter && !value ? "Todas as listas" : inherited ? "Usar a lista da tarefa principal" : "Sem lista")}
          onChange={e => onChange(e.target.value)}>
          {filter && <option value="">Todas as listas</option>}
          <option value={filter ? "none" : ""}>{inherited ? "Usar a lista da tarefa principal" : "Sem lista"}</option>
          {data?.lists.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </label>
      {children}
      <Button type="button" size="sm" variant="outline" disabled={disabled || busy} aria-label="Criar lista" title="Criar lista"
        aria-haspopup="dialog" aria-expanded={creating} onClick={() => {setCreating(true);setName("");setError("");}}><FolderPlus size={16}/></Button>
    </div>
    {creating && createPortal(
      <CrmDialog
        title="Criar lista"
        icon={FolderPlus}
        onClose={close}
        busy={busy}
        footer={
          <>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>Cancelar</Button>
            <Button type="button" disabled={!name.trim() || busy} onClick={() => void create()}>{busy ? "Criando…" : "Criar"}</Button>
          </>
        }
      >
        <label className="grid gap-1.5 text-sm font-medium">Nome da nova lista
          <Input data-dialog-autofocus maxLength={80} disabled={busy} value={name} placeholder="Ex.: Trabalho"
            onChange={e => setName(e.target.value)}
            onKeyDown={e => {if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void create(); }}} />
        </label>
        {error && <p className="mt-2 text-sm text-danger-text" role="alert">{error}</p>}
      </CrmDialog>, document.body)}
    {loadError && <small role="alert">{loadError} <button type="button" onClick={() => refresh(v => v + 1)}>Tentar novamente</button></small>}
  </div>;
}
