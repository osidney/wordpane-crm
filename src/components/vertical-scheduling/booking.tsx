"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ActionForm } from "@/components/automation/action-form";
import { manageSchedule, suggestTimes } from "@/server/vertical-scheduling/actions";
import type { PackageRow, scheduleCatalog, ScheduleModule } from "@/server/vertical-scheduling/service";
import { packageBalance, shifts, shortDate } from "./filters";
import { money, muted, ScheduleLabel, scheduleInputClass as input } from "./fields";

type Catalog = Awaited<ReturnType<typeof scheduleCatalog>>;
type Selection = {contact:string;service:string;professional:string;day:string;packageId:string};
type Results = {key:string; times?:string[]; error?:boolean};

export function Booking({module,initial,contacts,professionals,services,packages,today,last,timezone}:{
  module:ScheduleModule; initial:Selection; contacts:{id:string;name:string}[];
  professionals:Catalog["professionals"][number][]; services:Catalog["services"][number][]; packages:PackageRow[];
  today:string; last:string; timezone:string;
}) {
  const [draft,setDraft] = useState(initial);
  const [time,setTime] = useState("");
  const [lookup,setLookup] = useState<Results>();
  const {contact,professional,service,day,packageId}=draft;
  const key = JSON.stringify([contact,professional,service,day]);
  const result = lookup?.key===key ? lookup : undefined;
  const loading = !!result && !result.times && !result.error;
  const barber = module==="barber";
  const person = professionals.find(item=>item.id===professional);
  const serviceItem = services.find(item=>item.id===service);
  const eligible = packages.filter(pack=>pack.contactId===contact && pack.serviceId===service && packageBalance(pack,day).available>0);
  const invalidPack = packageId && !eligible.some(item=>item.id===packageId);
  const suggestions = !!(contact && professional && service && day && day>=today && day<=last);
  function change(field:keyof Selection,value:string) {
    setDraft({...draft,[field]:value,...(field==="contact"||field==="service"?{packageId:""}:{})});
    if(field!=="packageId") setTime("");
    setLookup(undefined);
  }
  async function check() {
    setLookup({key});
    try {
      const times = await suggestTimes(module,{contact,professional,service,day});
      setLookup(current=>current?.key===key ? {key,times} : current);
    } catch {
      setLookup(current=>current?.key===key ? {key,error:true} : current);
    }
  }
  return <ActionForm action={manageSchedule.bind(null,module)} label="Confirmar agendamento">
    <input type="hidden" name="op" value="book"/>
    <ScheduleLabel title={barber?"Cliente":"Paciente"}>
      <select className={input} name="contact" required value={contact} onChange={event=>change("contact",event.target.value)}>
        <option value="">Selecione um contato</option>
        {contacts.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </select>
    </ScheduleLabel>
    <ScheduleLabel title={barber?"Barbeiro":"Profissional"}>
      <select className={input} name="professional" required value={professional} onChange={event=>change("professional",event.target.value)}>
        <option value="">Selecione</option>
        {professionals.map(item=><option key={item.id} value={item.id}>{[item.name,item.location,item.specialization].filter(Boolean).join(" · ")}</option>)}
      </select>
    </ScheduleLabel>
    {person && <p className={muted}>{shifts(person.weekdays)} · {person.opens.slice(0,5)} às {person.closes.slice(0,5)}</p>}
    <ScheduleLabel title={barber?"Serviço":"Tipo de consulta"}>
      <select className={input} name="service" required value={service} onChange={event=>change("service",event.target.value)}>
        <option value="">Selecione</option>
        {services.map(item=><option key={item.id} value={item.id}>{item.name} · {item.duration} min · {money.format(item.price/100)}</option>)}
      </select>
    </ScheduleLabel>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <ScheduleLabel title="Data"><input name="day" type="date" className={input} min={today} required
        value={day} onChange={event=>change("day",event.target.value)}/></ScheduleLabel>
      <ScheduleLabel title="Horário"><input name="time" type="time" className={input} required
        value={time} onChange={event=>setTime(event.target.value)}/></ScheduleLabel>
    </div>
    {barber && <ScheduleLabel title="Forma de atendimento">
      <input type="hidden" name="packageId" value={packageId}/>
      <select className={input} required={!!invalidPack} value={invalidPack?"":packageId||"avulso"}
        onChange={event=>change("packageId",event.target.value==="avulso"?"":event.target.value)}>
        {invalidPack && <option value="">Escolha outra opção para esta data</option>}
        <option value="avulso">Avulso{serviceItem?" · "+money.format(serviceItem.price/100):""}</option>
        {eligible.map(pack=><option key={pack.id} value={pack.id}>
          Pacote · {packageBalance(pack,day).available} disponíveis{pack.expires?" · até "+shortDate(pack.expires):""}
        </option>)}
      </select>
      {invalidPack && <span role="alert" className="text-sm text-danger-text">O pacote não está disponível nessa data.</span>}
    </ScheduleLabel>}
    <p className="text-xs text-text-2">Horários de {timezone.replaceAll("_"," ")}. A disponibilidade é conferida ao salvar.</p>
    {suggestions && <Button type="button" variant="outline" onClick={check} disabled={loading}>{loading?"Consultando…":"Ver horários livres"}</Button>}
    {result?.error && <p role="alert" className={muted}>Falha ao consultar os horários. Tente novamente.</p>}
    {result?.times && (result.times.length ? <div className="flex max-h-40 flex-wrap gap-1.5 overflow-auto p-1" aria-label="Horários livres">
      {result.times.map(slot=><Button type="button" key={slot} size="sm" variant={slot===time?"default":"outline"} aria-pressed={slot===time}
        onClick={()=>setTime(slot)}>{slot}</Button>)}
    </div> : <p role="status" className={muted}>Sem sugestões para este dia. Tente outra data ou profissional.</p>)}
  </ActionForm>;
}
