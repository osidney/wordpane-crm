"use client";

import { useState } from "react";
import { formFieldClass } from "@/components/ui/form-field";
import { ScheduleLabel } from "@/components/vertical-scheduling/fields";

export function PurchaseContact({customers,leads,initial}:{
  customers:{id:string;name:string}[];leads:{id:string;contact:string;stage:string}[]|null;initial:string;
}) {
  const [contact,setContact]=useState(initial);
  const choices=leads?.filter(item=>item.contact===contact);
  return <>
    <ScheduleLabel title="Cliente">
      <select className={formFieldClass} name="contactId" required value={contact} onChange={event=>setContact(event.target.value)}>
        <option value="">Selecione um contato</option>
        {customers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </ScheduleLabel>
    {choices?.length ? <ScheduleLabel title="Negociação do cliente">
      <select key={contact} className={formFieldClass} name="leadId">
        <option value="">Sem negociação</option>
        {choices.map(item=><option key={item.id} value={item.id}>{item.stage} · {item.id.slice(-6)}</option>)}
      </select>
    </ScheduleLabel> : <>
      <input type="hidden" name="leadId" value=""/>
      {leads && contact && <p className="self-center text-sm text-text-2">Nenhuma negociação disponível para este cliente.</p>}
    </>}
  </>;
}
