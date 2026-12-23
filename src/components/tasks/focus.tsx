import {useState,useEffect} from "react";
import {Timer, Play, Pause} from "lucide-react";
import {Button} from "../ui/button";
import type {Task} from "./model";
import {clock} from "./productivity";
import r from "../routine.module.css";

export function Focus({task,busy,run}:{task:Task;busy:boolean;run:()=>void}) {
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    if(!task.timerStartedAt)return;
    const tick=setInterval(()=>setNow(Date.now()),1000);
    return ()=>clearInterval(tick);
  },[task.timerStartedAt]);
  const elapsed=task.timerStartedAt?Math.max(0,Math.floor((now-Date.parse(task.timerStartedAt))/1000)):0;
  return <div className={r.box}><h3><Timer size={17}/> Foco</h3><p>{task.title}</p>
    <div className={r.line}><strong role="timer" className="text-xl tabular-nums">{clock((task.spentSeconds??0)+Math.min(elapsed,task.timerLimit??Infinity))}</strong>
    <Button size="sm" disabled={busy||(!task.timerStartedAt&&task.blocked)} onClick={run}>{task.timerStartedAt?<><Pause size={15}/> Pausar</>:<><Play size={15}/> Iniciar</>}</Button></div>
    {task.timerStartedAt&&task.timerLimit&&<small>Pomodoro · {clock(Math.max(0,task.timerLimit-elapsed))}</small>}
  </div>;
}
