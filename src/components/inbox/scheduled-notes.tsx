"use client";
import { useEffect, useState } from "react";
import { Clock3, Lock } from "lucide-react";

type Pending = { id:string; body:string; audio?:boolean; interactiveType?:"buttons"|"carousel"|null; due:string; status:string };
export function ScheduledNotes({query}:{query:string}) {
  const [result,setResult]=useState<{query:string;items:Pending[];timezone:string}>();
  useEffect(()=>{
    const controller=new AbortController();
    let revision=0;
    async function refresh(){
      const current=++revision;
      try {
        const res=await fetch("/api/agenda/chat?"+query,{cache:"no-store",signal:controller.signal});
        if(!res.ok)return;
        const data=await res.json();
        if(current===revision && !controller.signal.aborted)setResult({query,...data});
      } catch { /* A próxima sincronização tenta novamente. */ }
    }
    void refresh();
    const timer=setInterval(()=>{if(document.visibilityState==="visible")void refresh();},15000);
    window.addEventListener("agenda:mensagens-atualizadas",refresh);
    window.addEventListener("focus",refresh);
    return ()=>{controller.abort();clearInterval(timer);window.removeEventListener("focus",refresh);window.removeEventListener("agenda:mensagens-atualizadas",refresh);};
  },[query]);
  if(result?.query!==query || !result.items.length)return null;
  const format=new Intl.DateTimeFormat("pt-BR",{timeZone:result.timezone,dateStyle:"short",timeStyle:"short"});
  return <aside aria-label="Notas de mensagens agendadas" className="mx-3 mb-1 max-h-[24vh] shrink-0 space-y-1 overflow-y-auto rounded-xl">
    {result.items.map(item=><article key={item.id} className="rounded-xl border border-warning-soft bg-warning-tint px-3 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-warning-text"><Lock size={12}/> Nota interna
        <Clock3 size={13}/><span>{item.status==="sending"?"Envio em andamento":item.audio?"Áudio agendado":item.interactiveType==="buttons"?"Botões agendados":item.interactiveType==="carousel"?"Carrossel agendado":"Mensagem agendada"} · <time dateTime={item.due} title={result.timezone}>{format.format(new Date(item.due))}</time></span>
      </div><p className="mt-1 whitespace-pre-wrap break-words">{item.body}</p>
    </article>)}</aside>;
}
