import type { Espera } from "./esperando";
import type { Reminder } from "@/components/pipeline/action-reminders";

export const noticeKey=(r:Reminder)=>[r.kind??"offer",r.id,r.version,r.kind==="proposal" && r.version===2?r.due:r.taskReminder].join(":");
export const waitKey=(w:Espera)=>"wait:"+w.id+":"+w.desde;

export function remainingSnoozes(value:unknown,now:number):Record<string,number>{
  if(!value || typeof value!=="object" || Array.isArray(value))return {};
  return Object.fromEntries(Object.entries(value).filter(([key,until])=>key.includes(":") && typeof until==="number" && until>now));
}

export function wakeTime(minutes:number,now=new Date()){
  if(minutes>0)return now.getTime()+minutes*60000;
  return new Date(now.getFullYear(),now.getMonth(),now.getDate()+1,9).getTime();
}

// Related records stay together, even when different modules generated the events.
// Never group on display names. Two people can share the same name.
export function recordKey(item:Reminder){
  if(item.kind==="task" || item.taskId)return "task:"+(item.taskId??item.id);
  if(!item.kind || item.leadId)return "lead:"+(item.leadId??item.id);
  if(item.conversationId)return "conversation:"+item.conversationId;
  if(item.href?.startsWith("/inbox?")){
    const id=new URLSearchParams(item.href.slice(7)).get("conversation");
    if(id)return "conversation:"+id;
  }
  return noticeKey(item);
}

export type DayCounts={atendimentos:number;foraDoPrazo:number;alertas:number;mencoes:number;retornos:number;outros:number};
export function localBrief(c:DayCounts){
  const lines=[];
  if(c.alertas)lines.push("Revise os alertas de supervisão e orçamento ("+c.alertas+").");
  if(c.foraDoPrazo)lines.push("Priorize os atendimentos com prazo vencido ("+c.foraDoPrazo+").");
  if(c.atendimentos>c.foraDoPrazo)lines.push("Responda à fila de espera, começando pelas conversas mais antigas.");
  if(c.retornos)lines.push("Confira propostas e follow-ups ("+c.retornos+") antes de programar novos retornos.");
  if(c.mencoes)lines.push("Veja as menções da equipe ("+c.mencoes+").");
  if(c.outros)lines.push("Organize os demais lembretes ("+c.outros+") por prazo.");
  return lines.join(" ")||"Sem avisos pendentes no momento.";
}
