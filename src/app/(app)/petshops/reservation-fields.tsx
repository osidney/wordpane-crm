"use client";

import { useState } from "react";
import { formFieldClass as field } from "@/components/ui/form-field";
import { availableCredits, type Credit } from "./filters";

type PetOption = { id:string; tutor:string; label:string };
type ServiceOption = { id:string; label:string; category:string };
type LeadOption = { id:string; tutor:string; stage:string; funnel:string };
const label="grid min-w-0 gap-1 text-sm font-medium";
const grid="grid gap-3 sm:grid-cols-2";

export function ReservationFields({ pets, services, leads, packages, today, initial }: {
  pets:PetOption[]; services:ServiceOption[]; leads:LeadOption[]; packages?:Credit[];
  today:string; initial:{ pet?:string; service?:string; credit?:string; day:string };
}) {
  const [pet,setPet]=useState(initial.pet??"");
  const [service,setService]=useState(initial.service??"");
  const [day,setDay]=useState(initial.day);
  const [credit,setCredit]=useState(initial.credit??"");
  const customer=pets.find(item=>item.id===pet)?.tutor;
  const matching=leads.filter(item=>item.tutor===customer);
  const valid=availableCredits(packages??[],pet,service,day);
  const invalid=!!credit && !valid.some(item=>item.id===credit);
  const grooming=services.find(item=>item.id===service)?.category==="grooming";
  return <>
    <div className={grid}>
      <label className={label}>Pet
        <select name="pet" className={field} value={pet} onChange={e=>setPet(e.target.value)} required>
          <option value="">Selecione</option>{pets.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
      <label className={label}>Serviço
        <select name="service" className={field} value={service} onChange={e=>setService(e.target.value)} required>
          <option value="">Selecione</option>{services.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}
        </select>
      </label>
    </div>
    {packages && <>
      <div className={grid}>
        <label className={label}>Data de entrada<input name="day" type="date" min={today} className={field} required value={day}
          onChange={e=>setDay(e.target.value)} /></label>
        <label className={label}>Horário de entrada<input name="time" type="time" className={field} required /></label>
        {!grooming&&<>
          <label className={label}>Data de saída<input name="endDay" type="date" min={day} className={field} /></label>
          <label className={label}>Horário de saída<input name="endTime" type="time" className={field} /></label>
        </>}
      </div>
      <p className="text-sm text-text-2">{grooming?"Em banho e tosa, a saída segue a duração do serviço.":"Deixe a saída em branco para usar a duração padrão do serviço."}</p>
      <label className={label}>Usar crédito de pacote
        <input type="hidden" name="package" value={credit}/>
        <select className={field} required value={invalid?"":credit||"avulsa"} onChange={e=>setCredit(e.target.value==="avulsa"?"":e.target.value)}>
          {invalid && <option value="">Escolha como continuar</option>}
          <option value="avulsa">Reserva avulsa</option>
          {valid.map(item=><option key={item.id} value={item.id}>{item.title} · {item.credits-item.reserved-item.consumed} disponíveis</option>)}
        </select>
      </label>
      <p className="text-sm text-text-2" role="status">{invalid?"O crédito selecionado está indisponível. Confira a validade ou escolha outro tipo de reserva.":
        credit?"A reserva utilizará um crédito deste pacote.":!pet||!service?"Escolha o pet, o serviço e a data para consultar os créditos disponíveis.":
        valid.length?"Há crédito disponível. Selecione o pacote para utilizá-lo.":"Nenhum pacote com saldo para este pet, serviço e data."}</p>
    </>}
    {!credit && matching.length>0 && <label className={label}>Negociação do tutor
      <select name="lead" key={customer} className={field} defaultValue="">
        <option value="">Sem negociação</option>
        {matching.map(item=><option key={item.id} value={item.id}>{item.funnel} · {item.stage}</option>)}
      </select>
    </label>}
  </>;
}
