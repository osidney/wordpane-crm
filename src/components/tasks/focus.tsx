import {useState,useEffect} from "react";
import {Timer, Play, Pause} from "lucide-react";
import {Button} from "../ui/button";
import type {Task} from "./model";
import {clock} from "./productivity";
import s from "./tasks.module.css";

export function Focus({task,busy,run}:{task:Task;busy:boolean;run:()=>void}) {
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    if(!task.timerStartedAt)return;
    const tick=setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(tick);
  },[task.timerStartedAt]);
  const elapsed=task.timerStartedAt?Math.max(0,Math.floor((now-Date.parse(task.timerStartedAt))/1000)):0;
  const remaining=task.timerStartedAt && !task.timerLimit ? null : Math.max(0,(task.timerLimit??1500)-elapsed);
  return <div className={s.focusCard}>
    <h3><Timer size={18}/> Modo foco</h3>
    <p title={task.title}>{task.title}</p>
    <div>
      <strong role="timer">{remaining===null ? clock((task.spentSeconds??0)+elapsed) : clock(remaining).slice(3)}</strong>
      <Button size="sm" disabled={busy||(!task.timerStartedAt&&task.blocked)} onClick={run}>
        {task.timerStartedAt ? <><Pause size={15}/> {remaining===0?"Concluir foco":"Pausar"}</> : <><Play size={15}/> Iniciar</>}
      </Button>
    </div>
    {remaining===0 && <small role="status">Tempo de foco concluído.</small>}
    {!task.timerStartedAt && <small>Pomodoro · 25 min{task.spentSeconds ? " · Total "+clock(task.spentSeconds) : ""}</small>}
  </div>;
}
