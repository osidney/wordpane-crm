"use client";
import panel from "@/components/customer-panel.module.css";
import { ListChecks } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { NextAction, type ActionLead } from "@/components/pipeline/next-action";
import type { TeamDirectory } from "@/lib/work-queue";

export function ConversationNextAction({leadId}:{leadId:string}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const [open,setOpen] = useState(false);
  const [data,setData] = useState<{lead:ActionLead;team:TeamDirectory} | null>(null);
  const [notice,setNotice] = useState("");
  async function load() {
    request.current?.abort();
    const controller=new AbortController();
    request.current=controller;
    try {
      const r=await fetch("/api/pipeline/leads/"+encodeURIComponent(leadId)+"/next-action",{signal:controller.signal,cache:"no-store"});
      if(!r.ok) throw Error();
      const result=await r.json();
      if (!controller.signal.aborted) setData(result);
    } catch {
      if(!controller.signal.aborted) setNotice("Não foi possível carregar a próxima ação.");
    }
  }
  useEffect(()=>{
    if(!open) return;
    dialog.current?.showModal();
    void load();
    return ()=>request.current?.abort();
    // The parent keys this component by offer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[open,leadId]);
  return <>
    <button type="button" className={panel.offerAction} aria-haspopup="dialog" onClick={()=>{setNotice("");setData(null);setOpen(true);}}><ListChecks aria-hidden />Próxima ação</button>
    {open && createPortal(<dialog ref={dialog} aria-label="Próxima ação" onClose={()=>setOpen(false)}
      className="max-h-[88dvh] w-[min(96vw,30rem)] overflow-auto rounded-xl border bg-background p-3 text-foreground backdrop:bg-black/40">
      <Button size="sm" variant="ghost" onClick={()=>dialog.current?.close()}>Voltar à conversa</Button>
      {data ? <NextAction key={data.lead.nextVersion} lead={data.lead} team={data.team} onChanged={async(saved)=>{if(saved) dialog.current?.close(); else await load();}}/> : !notice && <p role="status" className="p-4 text-sm">Carregando ação…</p>}
      {notice && <p role="alert" className="p-4 text-sm">{notice}</p>}
    </dialog>,document.body)}
  </>;
}
