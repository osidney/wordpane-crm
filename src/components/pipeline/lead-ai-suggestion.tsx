"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { useEvents } from "@/components/use-events";
import { Button } from "@/components/ui/button";

type Suggestion = {id:string;stageName:string;reason:string;nextAction:string|null;evidence:string|null;evidenceId:string|null;conversation:string};
export function LeadAiSuggestion({id,onChanged}: {id:string;onChanged:()=>Promise<void>}) {
  const [item,setItem] = useState<Suggestion|null>(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const endpoint = "/api/pipeline/leads/"+encodeURIComponent(id)+"/ai";
  const load = useCallback(async(signal?:AbortSignal)=>{
    try {
      const res = await fetch(endpoint,{cache:"no-store",signal});
      if (res.ok && !signal?.aborted) setItem((await res.json()).suggestion);
    } catch { /* The next refresh retries. */ }
  },[endpoint]);
  useEffect(()=>{
    const controller = new AbortController();
    void load(controller.signal);
    const timer = window.setInterval(()=>void load(controller.signal),15000);
    return ()=>{controller.abort();clearInterval(timer);};
  },[load]);

  useEvents({onPipelineUpdated:()=>void load()});

  async function review(action:"apply"|"dismiss") {
    if (!item || busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(endpoint,{method:"PATCH",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({action,suggestionId:item.id})});
      if (!res.ok) throw new Error((await res.json()).error?.message || "Não foi possível atualizar.");
      setItem(null);
      await Promise.all([onChanged(),load()]);
    } catch(failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível atualizar.");
    } finally {setBusy(false);}
  }
  if (!item) return null;
  return <section className="grid gap-2 rounded-2xl border bg-brand-tint p-3" aria-label="Sugestão da IA">
    <h3 className="flex items-center gap-2 text-sm font-semibold text-brand-text"><Sparkles size={16} aria-hidden/> Sugestão da IA</h3>
    <p className="text-sm font-medium">Avançar para {item.stageName}</p>
    <p className="text-xs text-text-2">{item.reason}</p>
    {item.evidence&&<blockquote className="rounded-lg border bg-card p-2 text-xs text-text-2">{item.evidence}</blockquote>}
    {item.evidenceId&&<Link className="justify-self-start text-xs font-medium text-brand-text underline"
      href={"/inbox?"+new URLSearchParams({conversation:item.conversation,message:item.evidenceId})}>Ver mensagem de referência</Link>}
    {item.nextAction&&<p className="text-xs text-text-2"><strong>Próxima ação sugerida</strong> · {item.nextAction}</p>}
    <div className="flex flex-wrap gap-2">
      <Button size="sm" disabled={busy} onClick={()=>void review("apply")}>Aplicar etapa</Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={()=>void review("dismiss")}>Dispensar</Button>
    </div>
    {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
  </section>;
}
