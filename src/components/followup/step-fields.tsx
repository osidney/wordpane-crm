"use client";

import { useContext } from "react";
import { TasksModuleContext } from "@/components/tasks/module-context";
import { WhatsAppTextarea } from "@/components/ui/whatsapp-textarea";
import { followupModes, type FollowupStep } from "@/lib/followup";

export const followupField="min-h-10 w-full rounded-xl border border-border-strong bg-background px-3 py-2 text-sm";
export const followupLabel="grid min-w-0 gap-1.5 text-sm font-medium";

export function StepFields({step,index,onChange,stacked=false}:{
  step:FollowupStep;index:number;onChange:(step:FollowupStep)=>void;stacked?:boolean;
}) {
  const tasks=useContext(TasksModuleContext);
  return <div className="space-y-3">
    <div className={stacked?"grid gap-3":"grid gap-3 sm:grid-cols-2"}>
      <label className={followupLabel}>Modo<select aria-label="Modo do retorno" className={followupField} value={step.mode}
        onChange={event=>{
          const mode=event.target.value as FollowupStep["mode"];
          onChange({...step,mode,message:mode==="message"?step.message:undefined,createTask:mode==="manual"?step.createTask:undefined});
        }}>
        {Object.entries(followupModes).map(([value,name])=><option key={value} value={value}>{name}</option>)}
      </select></label>
      <label className={followupLabel}>{index===0?"Aguardar após a entrada (horas)":"Aguardar após o retorno anterior (horas)"}
        <input className={followupField} value={step.hours || ""} type="number" min={1} max={720} required
          onChange={event=>onChange({...step,hours:Number(event.target.value)})}/>
      </label>
    </div>
    {step.mode==="message" && <div className="space-y-2">
      <WhatsAppTextarea label={"Mensagem do retorno "+(index+1)} rows={4} maxLength={900} required
        value={step.message ?? ""} placeholder="Escreva a mensagem para o cliente"
        onValueChange={message=>onChange({...step,message})}/>
      <p className="text-right text-xs tabular-nums text-text-2">{step.message?.length ?? 0} / 900</p>
      {step.message?.trim() && <details className="rounded-xl border bg-card p-3 text-sm">
        <summary className="cursor-pointer font-medium">Prévia do texto</summary>
        <p className="mt-2 whitespace-pre-wrap break-words rounded-xl bg-brand-tint px-3 py-2 text-foreground">{step.message}</p>
      </details>}
    </div>}
    {step.mode==="manual" && tasks && <label className="flex items-start gap-2 text-sm">
      <input type="checkbox" className="mt-1" checked={!!step.createTask}
        onChange={event=>onChange({...step,createTask:event.target.checked})}/>
      Criar tarefa vinculada quando chegar o prazo
    </label>}
  </div>;
}
