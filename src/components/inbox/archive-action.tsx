"use client";
import { Archive, ArchiveRestore } from "lucide-react";
import { useState } from "react";
import type { ZernioThread } from "@/lib/zernio-inbox";

export function ArchiveAction({target,archived,onDone,withText=false}:{
  target:{conversationId:string}|{accountId:string;thread:ZernioThread};
  withText?:boolean;archived?:boolean;onDone:()=>void;
}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  const label=archived?"Reabrir conversa":"Encerrar e arquivar conversa";
  const Icon=archived?ArchiveRestore:Archive;
  async function change(){
    setBusy(true);setError("");
    try {
      const res=await fetch("/api/inbox/archive",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({...target,archived:!archived})});
      if(!res.ok)throw Error((await res.json()).error?.message || "Falha ao atualizar a conversa.");
      onDone();
    } catch(e){setError(e instanceof Error?e.message:"Falha de conexão.");}
    finally{setBusy(false);}
  }
  return <div className="relative shrink-0"><button type="button" title={label} aria-label={label} disabled={busy} onClick={()=>void change()} className={withText ? "flex items-center gap-1.5 rounded text-[13px] text-text-3 hover:text-foreground" : "rounded-full border border-border-strong p-1.5 text-text-3 hover:text-foreground"}><Icon size={withText?14:16}/>{withText && (archived ? "Reabrir conversa" : "Arquivar conversa")}</button>
    {error && <p role="alert" className="absolute right-0 top-full z-20 w-48 rounded-md border bg-background p-2 text-xs text-danger-text">{error}</p>}</div>;
}
