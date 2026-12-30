"use client";
import { Archive, ArchiveRestore, CircleCheck, Star } from "lucide-react";
import { useState } from "react";
import type { ZernioThread } from "@/lib/zernio-inbox";

const notices: Record<string,string> = {
  queued: "Avaliação solicitada. Acompanhe o envio em Resultados.",
  cooldown: "Conversa fechada. O cliente já recebeu um convite recentemente.",
  no_reply: "Conversa fechada. A avaliação exige uma resposta da equipe ou da IA durante o atendimento.",
  disabled: "Conversa fechada. O módulo de avaliações está desativado.",
  unsupported: "Conversa fechada. A avaliação está disponível em conversas reais de WhatsApp.",
};

export function ArchiveAction({target,archived,onDone,compact=false,withText=false,feedback=false}:{
  target:{conversationId:string}|{accountId:string;thread:ZernioThread};
  compact?:boolean;withText?:boolean;archived?:boolean;feedback?:boolean;onDone:()=>void;
}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const label=archived?"Reabrir conversa":feedback?"Fechar sem avaliação":"Fechar conversa";
  const Icon=archived?ArchiveRestore:compact?CircleCheck:Archive;
  async function change(requestFeedback=false){
    setBusy(true);setError("");setNotice("");
    try {
      const res=await fetch("/api/inbox/archive",{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({...target,archived:!archived,requestFeedback})});
      const result=await res.json();
      if(!res.ok)throw Error(result.error?.message || "Falha ao atualizar a conversa.");
      if (result.feedback) setNotice(notices[result.feedback] ?? "");
      onDone();
    } catch(e){setError(e instanceof Error?e.message:"Falha de conexão.");}
    finally{setBusy(false);}
  }
  const textClass = "flex items-center gap-1.5 rounded text-[13px] text-text-3 hover:text-foreground";
  return <div className="relative shrink-0 space-y-2">
    <button type="button" title={label} aria-label={label} disabled={busy} onClick={()=>void change(false)}
      className={compact ? "inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-brand-text hover:bg-subtle" : withText ? textClass : "rounded-full border border-border-strong p-1.5 hover:bg-subtle"}>
      <Icon size={withText?14:16} aria-hidden />{compact && <span>{archived ? "Reabrir" : "Concluir"}</span>}{withText && <span>{label}</span>}
    </button>
    {feedback && !archived && <button type="button" className={textClass} disabled={busy} onClick={()=>void change(true)}>
      <Star size={14} aria-hidden /> Fechar e enviar avaliação
    </button>}
    {notice&&<p role="status" className="text-xs text-text-2">{notice}</p>}
    {error&&<p role="alert" className={compact ? "absolute right-0 z-20 w-52 rounded-lg border bg-card p-2 text-xs text-danger-text" : "mt-2 text-xs text-danger-text"}>{error}</p>}
  </div>;
}
