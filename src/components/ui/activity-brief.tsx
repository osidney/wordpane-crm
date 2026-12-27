"use client";
import { Sparkles, Undo2, AlarmClockPlus } from "lucide-react";
import {useState} from "react";
import {localBrief,wakeTime,type DayCounts} from "@/lib/activity";
import {useSnoozes} from "./snoozes";
import s from "./activity-bell.module.css";

export function Snooze({id,name,deadline}:{id:string;name:string;deadline?:number}){
  const {until,set}=useSnoozes();
  const [open,toggle]=useState(false);
  const time=until[id];
  const [custom,choose]=useState("");
  const [invalid,report]=useState(false);
  const schedule=(at:number)=>{
    if(!Number.isFinite(at) || at<=Date.now() || (deadline!==undefined && at>=deadline)){
      report(true);return;
    }
    report(false);toggle(false);set(id,at);
  };
  return <>
    <button type="button" className={s.delay} title={time?"Trazer de volta":"Adiar aviso"}
      aria-label={(time?"Trazer de volta · ":"Adiar aviso · ")+name}
      aria-expanded={time?undefined:open} onClick={()=>time?set(id,0):toggle(!open)}>
      {time?<Undo2 size={16}/>:<AlarmClockPlus size={17}/>}
    </button>
    {time?<small className={s.delayMenu}>Retorna em {new Date(time).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"})}</small>:
      open && <div className={s.delayMenu} role="group" aria-label="Adiar neste navegador">
        {([[15,"15 min"],[60,"1 hora"],[0,"Amanhã às 9h"]] as const).map(([minutes,label])=>
          <button type="button" key={minutes} disabled={deadline!==undefined && wakeTime(minutes)>=deadline}
            onClick={()=>schedule(wakeTime(minutes))}>{label}</button>)}
        <div className={s.customTime}>
          <input type="datetime-local" aria-label="Escolher data e hora" value={custom}
            onChange={e=>{choose(e.target.value);report(false)}}/>
          <button type="button" disabled={!custom} onClick={()=>schedule(Date.parse(custom))}>Adiar</button>
        </div>
        {invalid && <small role="alert">Escolha um horário futuro{deadline?" anterior ao prazo":""}.</small>}
        <small>Neste navegador · {deadline?"Só é possível adiar até antes do prazo.":"O prazo original continua valendo."}</small>
      </div>}
  </>;
}

type Brief={ai:boolean;summary:string};
export function ActivityBrief({counts}:{counts:DayCounts}){
  const {scope}=useSnoozes();
  const [result,show]=useState<Brief|null>(null);
  const [pending,wait]=useState(false);
  async function toggle(){
    if(result){show(null);return}
    const body=JSON.stringify(counts);
    const cache=scope+":brief";
    const stamp=new Date().toDateString()+body;
    try{
      const item=JSON.parse(sessionStorage.getItem(cache)||"null");
      if(item?.stamp===stamp && typeof item.data?.summary==="string"){show(item.data);return}
    }catch{/* Session persistence optional */}
    wait(true);
    try{
      const response=await fetch("/api/pipeline/action-reminders/summary",{method:"POST",headers:{"Content-Type":"application/json"},body});
      if(!response.ok)throw new Error();
      const data:Brief=await response.json();
      show(data);
      if(data.ai)try{sessionStorage.setItem(cache,JSON.stringify({stamp,data}))}catch{/* Session persistence optional */}
    }catch{show({summary:localBrief(counts),ai:false})}finally{wait(false)}
  }
  return <div className={s.brief}>
    <button type="button" aria-expanded={!!result} disabled={pending} onClick={()=>void toggle()}>
      <Sparkles size={17}/> Resumo do dia <span>{pending?"Preparando…":result?"Recolher":"Resumir com IA"}</span>
    </button>
    {result && <div role="status"><p>{result.summary}</p>
      <small>{result.ai?"Resumo por IA com as contagens dos avisos ativos.":"Resumo local por prioridade · IA indisponível."}</small>
    </div>}
  </div>
}
