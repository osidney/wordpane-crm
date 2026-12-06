"use client";
import {useState} from "react";
import type {StageDto} from "@/lib/types";
import {Button} from "@/components/ui/button";

type Props = {
  leadId:string;
  current:StageDto;
  stages:StageDto[];
  funnels:{id:string;name:string}[];
  onSaved:(stageId:string)=>void;
};
export function ConversationPipeline({leadId,current,stages,funnels,onSaved}:Props) {
  const currentFunnel=current.funnelId ?? "principal";
  const [funnel,setFunnel]=useState(currentFunnel);
  const [stage,setStage]=useState(current.id);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const options=stages.filter(s=>(s.funnelId ?? "principal")===funnel);
  const changed=funnel!==currentFunnel || stage!==current.id;
  const field="mt-1 block w-full rounded-md border bg-background p-2 text-sm";
  async function save(){
    if(busy || !changed || !options.some(s=>s.id===stage))return;
    setBusy(true);setError("");
    try {
      const res=await fetch("/api/pipeline/leads/"+encodeURIComponent(leadId),{method:"PATCH",
        headers:{"Content-Type":"application/json"},body:JSON.stringify({stageId:stage,position:0,transfer:funnel!==currentFunnel})});
      if(!res.ok)throw Error((await res.json()).error?.message);
      onSaved(stage);
    }catch(e){setError(e instanceof Error && e.message ? e.message : "Não foi possível atualizar o funil ou a etapa.");}
    finally{setBusy(false);}
  }
  return <section aria-label="Funil de vendas" className="space-y-3 border-b p-4">
    <h4 className="kicker">Funil de vendas</h4>
    <label className="block text-xs">Funil<select className={field} value={funnel} disabled={busy} onChange={e=>{
      const id=e.target.value;setFunnel(id);setStage(id===currentFunnel?current.id:"");setError("");
    }}>{funnels.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
    <label className="block text-xs">Etapa<select className={field} value={stage} disabled={busy||!options.length} onChange={e=>{setStage(e.target.value);setError("");}}>
      {!stage && <option value="">{options.length?"Selecione a etapa":"Nenhuma etapa cadastrada"}</option>}
      {options.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    {changed && <div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy||!stage} onClick={()=>void save()}>{funnel===currentFunnel?"Salvar etapa":"Mudar de funil"}</Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={()=>{setFunnel(currentFunnel);setStage(current.id);setError("");}}>Cancelar</Button></div>}
    {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
  </section>;
}
