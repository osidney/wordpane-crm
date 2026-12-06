"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { mentionElementId } from "@/lib/mentions";
import { mentionBody, MentionPicker, type MentionPerson } from "@/components/mentions/picker";
import { useMentionFocus, useMentionNote } from "@/components/mentions/use-note-focus";
import { Button } from "@/components/ui/button";
import { CalendarCheck2, CalendarClock, Clock3, History, Layers3, LockKeyhole, NotebookPen, TrendingUp } from "lucide-react";
import styles from "./lead-drawer.module.css";

const activityTypes = {
  conversion: { label: "Conversão de anúncio", icon: TrendingUp },
  note: { label: "Anotação interna", icon: NotebookPen },
  scheduled: { label: "Ação agendada", icon: CalendarClock },
  updated: { label: "Ação atualizada", icon: Clock3 },
  completed: { label: "Ação concluída", icon: CalendarCheck2 },
  stage: { label: "Etapa da negociação", icon: Layers3 },
};
type Entry = {id:string; kind:keyof typeof activityTypes; body:string; author:string|null; moment:string; due:string|null};
const format = (iso:string) => new Date(iso).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});

export function LeadActivity({id, version, stage}:{id:string;version:number;stage:string}) {
  const url = "/api/pipeline/leads/" + encodeURIComponent(id) + "/activity";
  const [entries,setEntries] = useState<Entry[]>([]);
  const [more,setMore] = useState(false);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [draft,setDraft] = useState("");
  const [people,setPeople] = useState<MentionPerson[]>([]);
  const [highlight,setHighlight] = useState<Entry>();
  const target=useMentionNote();
  const body=mentionBody(draft,people);
  const visibleEntries=highlight && !entries.some(entry=>entry.id===highlight.id) ? [highlight,...entries] : entries;
  useMentionFocus(target,visibleEntries.some(entry=>entry.id === "a-"+target));
  const [message,setMessage] = useState("");
  const [failed,setFailed] = useState(false);
  const requestNumber = useRef(0);
  const noteId = useRef("");
  const load = useCallback(async (last?:Entry) => {
    const number = ++requestNumber.current;
    setLoading(true);
    setFailed(false);
    try {
      const query = last ? "?" + new URLSearchParams({before:last.moment,last:last.id})
        : target ? "?"+new URLSearchParams({nota:target}) : "";
      const res = await fetch(url+query,{cache:"no-store"});
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (number === requestNumber.current) {
        setEntries(previous => last ? [...previous,...data.items] : data.items);
        setMore(data.more);
        if (!last) setHighlight(data.highlight);
      }
    } catch {
      if (number === requestNumber.current) setFailed(true);
    } finally {
      if (number === requestNumber.current) setLoading(false);
    }
  },[url,target]);
  useEffect(() => {
    void load();
    return () => { requestNumber.current++; };
  },[load,version,stage]);

  async function save() {
    if (!draft.trim() || body.length>4000 || saving) return;
    noteId.current ||= crypto.randomUUID();
    setSaving(true);
    setMessage("");
    try {
      const res = await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({id:noteId.current,body,mentions:people.map(person=>person.id)})});
      if (!res.ok) throw new Error((await res.json()).error?.message);
      setDraft("");setPeople([]);
      noteId.current = "";
      setMessage("Anotação salva.");
      await load();
    } catch (error) { setMessage((error instanceof Error && error.message) || "Não foi possível confirmar o registro. Tente novamente."); }
    finally { setSaving(false); }
  }
  return <section aria-label="Histórico da negociação" className={styles.history}>
    <div className={styles.cardHeading}>
      <span className={styles.icon}><History size={17} aria-hidden /></span>
      <h4>Histórico da negociação</h4>
    </div>
    <div className={styles.noteComposer}>
      <label className="block text-sm font-medium">Anotação interna
        <textarea value={draft} maxLength={4000} disabled={saving} rows={3}
          onChange={e=>{setDraft(e.target.value);noteId.current="";setMessage("");}}
          placeholder="Registre o que foi combinado com o cliente…"
          className="mt-1 block w-full rounded-xl border bg-background p-2 text-sm" />
      </label>
      <MentionPicker kind="lead" record={id} text={draft} onText={setDraft} people={people}
        onPeople={value=>{setPeople(value);noteId.current="";}} disabled={saving} />
      {body.length>4000 && <p className="text-xs text-destructive">Reduza a anotação para incluir as menções.</p>}
      <div className={styles.noteFooter}>
        <p className="flex items-center gap-1.5 text-xs text-text-2"><LockKeyhole size={14} aria-hidden />Visível apenas para a equipe.</p>
        <Button size="sm" disabled={saving || !draft.trim() || body.length>4000} onClick={()=>void save()}>{saving?"Salvando…":"Salvar anotação"}</Button>
      </div>
      {message && <p role="status" className="text-xs">{message}</p>}
    </div>
    <ol className={styles.timeline}>{visibleEntries.map(entry => {
      const { label, icon: Icon } = activityTypes[entry.kind];
      return <li key={entry.id} className={styles.event} id={entry.kind==="note"?mentionElementId(entry.id.slice(2)):undefined} tabIndex={entry.kind==="note"?-1:undefined}>
        <span className={styles.icon}><Icon size={14} aria-hidden /></span>
        <div className="min-w-0">
          <strong>{label}</strong>
          <p className={styles.eventBody}>{entry.body}</p>
          {entry.due && <p className={styles.eventMeta}>Prazo · {format(entry.due)}</p>}
          <p className={styles.eventMeta}><Clock3 size={12} aria-hidden /> <time dateTime={entry.moment}>{format(entry.moment)}</time> · {entry.author ?? "Sistema ou equipe"}</p>
        </div>
      </li>;
    })}</ol>
    {failed && <p role="alert" className="text-sm">Não foi possível carregar o histórico. <button onClick={()=>void load()} className="underline">Tentar novamente</button></p>}
    {loading && <p role="status" className="text-xs text-text-2">Carregando histórico…</p>}
    {!failed && !loading && !entries.length && <p className="text-sm text-text-2">Nenhum registro nesta negociação.</p>}
    {more && <Button variant="outline" size="sm" disabled={loading} onClick={()=>void load(entries.at(-1))}>Ver registros anteriores</Button>}
  </section>;
}
