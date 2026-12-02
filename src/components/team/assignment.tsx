"use client";
import { useState } from "react";
import type { TeamDirectory } from "@/lib/work-queue";

export function Assignment({id, owner, team, email, refresh}: {
  id:string; owner?:string|null; team:TeamDirectory;
  email?:{ accountId:string; proof:string }; refresh:()=>void;
}) {
  const [busy,setBusy]=useState(false),[error,setError]=useState("");
  async function change(value:string) {
    setBusy(true); setError("");
    try {
      const res=await fetch("/api/inbox/assignment",{method:"PUT",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({id,email,previous:owner??null,assignee:value||null})});
      if(!res.ok) setError((await res.json()).error.message);
      refresh();
    } catch { setError("Falha ao salvar o responsável."); } finally {setBusy(false);}
  }
  return <div className="max-w-[9rem] text-xs">
    <select className="w-full truncate rounded-lg border bg-background px-1 py-1.5" aria-label="Responsável pelo atendimento" disabled={busy}
      value={owner??""} onChange={e=>void change(e.target.value)}>
      <option value="">Sem responsável</option>
      {team.members.map(m=><option key={m.id} value={m.id}>{m.id===team.current && !owner ? "Assumir atendimento" : m.name}</option>)}
    </select>
    {error && <span role="alert" className="text-danger-text">{error}</span>}
  </div>;
}
