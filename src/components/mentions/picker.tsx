"use client";

import { AtSign, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import type { MentionKind } from "@/lib/mentions";

export type MentionPerson = { id:string; name:string; email:string };

export function mentionBody(text:string,people:MentionPerson[]) {
  return people.length ? text.trim() + "\n\n" + people.map(person=>"@"+person.name).join(" · ") : text.trim();
}

const fragmentPattern = /(?:^|\s)@([^\n@]{0,60})$/u;

export function MentionPicker({kind,record,text,onText,people,onPeople,disabled}: {
  kind:MentionKind;record:string;text:string;onText:(text:string)=>void;
  people:MentionPerson[];onPeople:(people:MentionPerson[])=>void;disabled?:boolean;
}) {
  const fragment = text.match(fragmentPattern);
  const [opened,setOpened] = useState(false);
  const [ignored,setIgnored] = useState("");
  const [query,setQuery] = useState("");
  const [result,setResult] = useState<{query:string;people:MentionPerson[];error?:boolean}>();
  const id=useId();
  const shown = opened || Boolean(fragment && ignored!==text);
  const term = opened ? query : fragment?.[1] ?? "";

  useEffect(()=>{
    if (!shown) return;
    const controller=new AbortController();
    const timeout=setTimeout(async ()=>{
      const params=new URLSearchParams({kind,record,view:"people",q:term});
      try {
        const response=await fetch("/api/mentions?"+params,{signal:controller.signal,cache:"no-store"});
        if (!response.ok) throw new Error();
        const data=await response.json() as {people:MentionPerson[]};
        if (!controller.signal.aborted) setResult({query:term,people:data.people});
      } catch {
        if (!controller.signal.aborted) setResult({query:term,people:[],error:true});
      }
    },term ? 170 : 0);
    return ()=>{clearTimeout(timeout);controller.abort();};
  },[kind,record,shown,term]);

  function close() {
    setIgnored(text);
    setOpened(false);
  }

  function choose(person:MentionPerson) {
    if (people.length >= 20) return;
    onPeople([...people,person]);
    if (fragment) onText(text.slice(0,fragment.index).trimEnd());
    close();
  }
  const choices=result?.query===term ? result.people.filter(person=>!people.some(x=>x.id===person.id)) : [];
  return <div className="grid gap-1.5">
    {people.length>0 && <div className="flex flex-wrap gap-1.5">{people.map(person=>(
      <button key={person.id} type="button" disabled={disabled}
        aria-label={"Remover menção a "+person.name} onClick={()=>onPeople(people.filter(x=>x.id!==person.id))}
        className="inline-flex items-center gap-1 rounded-full bg-brand-tint px-2 py-1 text-xs font-medium text-brand-text">
        @{person.name}<X size={12} aria-hidden />
      </button>
    ))}</div>}
    <Button type="button" variant="ghost" size="sm" className="justify-self-start"
      disabled={disabled || people.length>=20} aria-expanded={shown} aria-controls={shown?id:undefined}
      onClick={()=>{if(shown) close(); else {setQuery(fragment?.[1] ?? "");setOpened(true);}}}>
      <AtSign size={15} aria-hidden /> Mencionar pessoa
    </Button>
    {shown && <div id={id} className="grid max-h-52 gap-1 overflow-auto rounded-lg border bg-card p-2">
      {opened && <input type="search" aria-label="Buscar pessoa para mencionar" value={query}
        onChange={event=>setQuery(event.target.value)} maxLength={120}
        className="rounded-md border bg-background px-2 py-1.5 text-sm" />}
      {choices.map(person=><Button type="button" size="sm" variant="ghost" key={person.id}
        disabled={disabled} className="h-auto min-h-8 flex-wrap justify-start text-left" onClick={()=>choose(person)}>
          <span>{person.name}</span><span className="text-text-2 font-normal">{person.email}</span>
        </Button>)}
      {!choices.length && <p role="status" className="p-2 text-xs text-text-2">
        {result?.query!==term ? "Buscando pessoas…" : result.error ? "Não foi possível buscar a equipe." : "Nenhuma pessoa disponível para mencionar."}
      </p>}
    </div>}
  </div>;
}
