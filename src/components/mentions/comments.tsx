"use client";

import { useCallback, useEffect, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { mentionElementId } from "@/lib/mentions";
import { mentionBody, MentionPicker, type MentionPerson } from "./picker";
import { useMentionFocus, useMentionNote } from "./use-note-focus";

type Comment = {id:string;body:string;author:string;createdAt:string};

export function InternalComments({kind,record}: {kind:"prospect"|"proposal";record:string}) {
  const target = useMentionNote();
  const [entries,setEntries]=useState<Comment[] | null>(null);
  const [canWrite,setCanWrite]=useState(false);
  const [text,setText]=useState("");
  const [people,setPeople]=useState<MentionPerson[]>([]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  useMentionFocus(target,!!entries?.some(item=>item.id===target));
  const load=useCallback(async (signal?:AbortSignal)=>{
    try {
      const query=new URLSearchParams({kind,record,nota:target});
      const response=await fetch("/api/mentions?"+query,{cache:"no-store",signal});
      if (!response.ok) throw new Error();
      const data=await response.json() as {notes:Comment[];canWrite:boolean};
      if (!signal?.aborted) {setEntries(data.notes);setCanWrite(data.canWrite);}
    } catch {
      if (!signal?.aborted) setError("Não foi possível carregar os comentários.");
    }
  },[kind,record,target]);
  useEffect(()=>{
    const controller=new AbortController();
    void load(controller.signal);
    return ()=>controller.abort();
  },[load]);
  const body=mentionBody(text,people);
  async function submit() {
    if (busy || !text.trim() || body.length>4000) return;
    setBusy(true);setError("");setNotice("");
    try {
      const response=await fetch("/api/mentions",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({kind,record,body,mentions:people.map(person=>person.id)})});
      const data=await response.json();
      if (!response.ok) throw new Error(data.error?.message || "Não foi possível salvar o comentário.");
      setText("");setPeople([]);setNotice("Comentário salvo.");await load();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível salvar o comentário.");
    } finally {setBusy(false);}
  }

  return <section className="grid min-w-0 gap-3 rounded-2xl border bg-card p-4" aria-label="Comentários internos">
    <h2 className="flex items-center gap-2 text-base font-semibold"><LockKeyhole size={17} className="text-brand-text" aria-hidden /> Comentários internos</h2>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {notice && <p role="status" className="text-xs text-brand-text">{notice}</p>}
    {entries?.length===0 && <p className="text-sm text-text-2">Nenhum comentário registrado.</p>}
    {entries?.map(comment=><article key={comment.id} id={mentionElementId(comment.id)} tabIndex={-1}
      className="rounded-xl border bg-subtle p-3 outline-brand focus:outline focus:outline-2">
      <p className="mb-1 text-xs text-text-2">{comment.author} · {new Date(comment.createdAt).toLocaleString("pt-BR")}</p>
      <p className="whitespace-pre-wrap break-words text-sm">{comment.body}</p>
    </article>)}
    {canWrite && <form className="grid gap-2" onSubmit={event=>{event.preventDefault();void submit();}}>
      <label className="grid gap-1 text-sm">Adicionar comentário
        <Textarea rows={3} maxLength={4000} value={text} onChange={event=>setText(event.target.value)} />
      </label>
      <MentionPicker {...{kind,record,text,people}} onText={setText} onPeople={setPeople} disabled={busy} />
      {body.length>4000 && <p className="text-xs text-destructive">Reduza o comentário para incluir as menções.</p>}
      <Button type="submit" size="sm" className="justify-self-start" disabled={busy || !text.trim() || body.length>4000}>
        {busy?"Salvando…":"Salvar comentário"}
      </Button>
    </form>}
  </section>;
}
