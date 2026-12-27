"use client";

import { useState } from "react";
import { ScheduleLabel, scheduleInputClass } from "@/components/vertical-scheduling/fields";

export function VisitProcedure({ procedures, slotMinutes }: {
  procedures: {id:string;name:string;duration:number}[]; slotMinutes: number;
}) {
  const [session,setSession] = useState(false);
  const [chosen,setChosen] = useState("");
  const exceeds = (item: {duration:number}) => item.duration > slotMinutes;
  return <>
    <ScheduleLabel title="Tipo de atendimento">
      <select className={scheduleInputClass} name="kind" value={session?"session":"evaluation"} onChange={event=>{
        const next = event.target.value==="session";
        if (next && procedures.some(item=>item.id===chosen && exceeds(item))) setChosen("");
        setSession(next);
      }}>
        <option value="evaluation">Avaliação</option><option value="session">Sessão avulsa</option>
      </select>
    </ScheduleLabel>
    <ScheduleLabel title="Procedimento">
      <select className={scheduleInputClass} name="procedureId" required value={chosen} onChange={event=>setChosen(event.target.value)}>
        <option value="">Selecione</option>
        {procedures.map(item=><option key={item.id} value={item.id} disabled={session && exceeds(item)}>
          {item.name} · {item.duration} min{session && exceeds(item)?" (excede o horário)":""}
        </option>)}
      </select>
      {session && procedures.some(exceeds) && <span role="status" className="text-xs text-text-2">
        A Agenda aceita sessões de até {slotMinutes} minutos. Procedimentos mais longos permitem apenas avaliação.
      </span>}
    </ScheduleLabel>
  </>;
}
