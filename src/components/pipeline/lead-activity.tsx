"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { LockKeyhole } from "lucide-react";

const labels = {
  conversion:"Conversão de anúncio", note: "Anotação interna", scheduled: "Ação agendada", updated: "Ação atualizada",
  completed: "Ação concluída", stage: "Etapa da negociação",
};
type Entry = {id:string; kind:keyof typeof labels; body:string; author:string|null; moment:string; due:string|null};
const format = (iso:string) => new Date(iso).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});

export function LeadActivity({id, version, stage}:{id:string;version:number;stage:string}) {
  const url = "/api/pipeline/leads/" + encodeURIComponent(id) + "/activity";
  const [entries,setEntries] = useState<Entry[]>([]);
  const [more,setMore] = useState(false);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [draft,setDraft] = useState("");
  const [message,setMessage] = useState("");
  const [failed,setFailed] = useState(false);
  const requestNumber = useRef(0);
  const noteId = useRef("");
  const load = useCallback(async (last?:Entry) => {
    const number = ++requestNumber.current;
    setLoading(true);
    setFailed(false);
    try {
      const query = last ? "?" + new URLSearchParams({before:last.moment,last:last.id}) : "";
      const res = await fetch(url+query,{cache:"no-store"});
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (number === requestNumber.current) {
        setEntries(previous => last ? [...previous,...data.items] : data.items);
        setMore(data.more);
      }
    } catch {
      if (number === requestNumber.current) setFailed(true);
    } finally {
      if (number === requestNumber.current) setLoading(false);
    }
  },[url]);
  useEffect(() => {
    void load();
    return () => { requestNumber.current++; };
  },[load,version,stage]);

  async function save() {
    if (!draft.trim() || saving) return;
    noteId.current ||= crypto.randomUUID();
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({id:noteId.current,body:draft.trim()})});
      if (!res.ok) throw new Error();
      setDraft("");
      noteId.current = "";
      setMessage("Anotação salva.");
      await load();
    } catch { setMessage("Não foi possível confirmar o registro. Tente novamente."); }
    finally { setSaving(false); }
  }
  return <section aria-label="Histórico da negociação" className="space-y-3 border-b p-4">
    <h3 className="font-semibold">Histórico da negociação</h3>
    <label className="block text-sm font-medium">Anotação interna
      <textarea value={draft} maxLength={4000} disabled={saving} rows={3}
        onChange={e=>{setDraft(e.target.value);noteId.current="";setMessage("");}}
        placeholder="Registre o que foi combinado com o cliente…"
        className="mt-1 block w-full rounded-md border bg-background p-2 text-sm" />
    </label>
    <p className="flex items-center gap-1.5 text-xs text-text-2"><LockKeyhole size={14}/>Visível apenas para a equipe.</p>
    <Button size="sm" disabled={saving || !draft.trim()} onClick={()=>void save()}>{saving?"Salvando…":"Salvar anotação"}</Button>
    {message && <p role="status" className="text-xs">{message}</p>}
    <ol className="divide-y">{entries.map(entry=><li key={entry.id} className="py-2 text-sm">
      <strong>{labels[entry.kind]}</strong>
      <p className="whitespace-pre-wrap break-words">{entry.body}</p>
      {entry.due && <p className="text-xs text-text-2">Prazo · {format(entry.due)}</p>}
      <p className="mt-1 text-xs text-text-2">{entry.author ?? "Sistema ou equipe"} · {format(entry.moment)}</p>
    </li>)}</ol>
    {failed && <p role="alert" className="text-sm">Não foi possível carregar o histórico. <button onClick={()=>void load()} className="underline">Tentar novamente</button></p>}
    {loading && <p role="status" className="text-xs text-text-2">Carregando histórico…</p>}
    {!failed && !loading && !entries.length && <p className="text-sm text-text-2">Nenhum registro nesta negociação.</p>}
    {more && <Button variant="outline" size="sm" disabled={loading} onClick={()=>void load(entries.at(-1))}>Ver registros anteriores</Button>}
  </section>;
}
