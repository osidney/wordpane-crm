"use client";
import { useState } from "react";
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
  async function create() {
    if (!name.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const { list } = await request<{list:TaskList}>("/api/tasks/lists", "POST", {name: name.trim()});
      refresh(v => v + 1);
      onChange(list.id);
      setName("");
      setCreating(false);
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
        aria-expanded={creating} onClick={() => {setCreating(!creating);setError("");}}><FolderPlus size={16}/></Button>
    </div>
    {creating && <div className={s.listPickerRow}>
      <input aria-label="Nome da nova lista" maxLength={80} autoFocus disabled={busy} value={name} placeholder="Nome da nova lista"
        onChange={e => setName(e.target.value)} onKeyDown={e => {if (e.key === "Enter") { e.preventDefault(); void create(); }}}/>
      <Button type="button" size="sm" disabled={!name.trim() || busy} onClick={() => void create()}>Criar</Button>
    </div>}
    {(loadError || error) && <small role="alert">{loadError || error} {loadError && <button type="button" onClick={() => refresh(v => v + 1)}>Tentar novamente</button>}</small>}
  </div>;
}
