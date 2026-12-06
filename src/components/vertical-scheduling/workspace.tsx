import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, ChevronRight, CircleDollarSign, Clock3, UsersRound } from "lucide-react";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { dayIsoInTz } from "@/lib/time/slots";
import { verticalCatalog } from "@/lib/verticals";
import { ActionForm } from "@/components/automation/action-form";
import { manageSchedule } from "@/server/vertical-scheduling/actions";
import {
  appointmentLabels, scheduleAppointments, scheduleCatalog, scheduleContacts, schedulePackages, type ScheduleModule,
} from "@/server/vertical-scheduling/service";
import { getSettings } from "@/server/agenda/settings";

export type ScheduleQuery = { guia?:string; busca?:string; atendimento?:string; contato?:string };

const input="min-h-10 min-w-0 w-full rounded-xl border bg-background px-3 py-2 text-sm";
const soft="rounded-xl border border-brand-soft bg-brand-tint px-2 py-1 text-xs font-semibold text-brand-text";
const days=[["1","Seg"],["2","Ter"],["3","Qua"],["4","Qui"],["5","Sex"],["6","Sáb"],["7","Dom"]] as const;
const money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
const isoDate=(day:string)=>day.split("-").reverse().join("/");

export function ScheduleBlock({title,children}:{title:string;children:ReactNode}){
  return <section className="min-w-0 space-y-4 rounded-2xl border bg-card p-4 sm:p-5"><h2 className="text-lg font-bold">{title}</h2>{children}</section>;
}
export function ScheduleLabel({title,children}:{title:string;children:ReactNode}){
  return <label className="grid min-w-0 gap-1 text-sm font-medium">{title}{children}</label>;
}
export const scheduleInputClass=input;

export async function ScheduleWorkspace({actor,module,query,header,extraTab,onAppointment,extra}:{
  actor:SessionContext;module:ScheduleModule;query:ScheduleQuery;
  header:ReactNode; extraTab?:{id:string;label:string};
  onAppointment?:(record:Awaited<ReturnType<typeof scheduleAppointments>>[number])=>ReactNode;
  extra?:ReactNode;
}){
  const org=actor.organizationId, path=verticalCatalog[module].path, tab=query.guia??"agenda",
    search=query.busca?.trim().slice(0,100)??"",editable=canUseModule(actor,module,true);
  const personal=module==="barber", permissions=canUseModule(actor,"contacts");
  const [settings,{professionals,services},contacts,appointments,packages]=await Promise.all([
    getSettings(org),scheduleCatalog(org,module),
    editable&&permissions?scheduleContacts(org,search,query.contato):[],
    scheduleAppointments(org,module,{search,contact:query.contato}),
    personal?schedulePackages(org,module,query.contato):[],
  ]);
  const today=dayIsoInTz(new Date(),settings.timezone);
  const dateTime=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:settings.timezone});
  const serviceLabel=module==="clinic"?"Tipo de consulta":"Serviço";
  const personLabel=module==="clinic"?"Paciente":"Cliente";
  const nav=[{id:"agenda",label:"Agenda"},{id:"cadastros",label:"Profissionais e serviços"},
    ...(personal?[{id:"pacotes",label:"Pacotes"}]:[]),...(extraTab?[extraTab]:[])];
  const record=appointments.find(item=>item.id===query.atendimento);
  const action=manageSchedule.bind(null,module);
  const appointmentLink=(id:string)=>path+"?"+new URLSearchParams({atendimento:id,...(search?{busca:search}:{}),...(query.contato?{contato:query.contato}:{})});
  const Operation=({op,label,children,secondary=false}:{op:string;label:string;children?:ReactNode;secondary?:boolean})=>
    <ActionForm action={action} label={label} secondary={secondary}><input type="hidden" name="op" value={op} />{children}</ActionForm>;
  const contactPicker=<ScheduleLabel title={personLabel}><select name="contact" className={input} required defaultValue={query.contato??""}>
    <option value="">Selecione</option>{contacts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
  </select></ScheduleLabel>;
  const servicePicker=<ScheduleLabel title={serviceLabel}><select name="service" className={input} required>
    <option value="">Selecione</option>{services.filter(s=>s.active).map(s=><option key={s.id} value={s.id}>{s.name} · {s.duration} min</option>)}
  </select></ScheduleLabel>;
  return <main className="mx-auto max-w-7xl space-y-5 p-4 md:p-7">
    {header}
    <nav aria-label="Seções" className="flex flex-wrap gap-2 border-b pb-3">
      {nav.map(item=><Link key={item.id} href={path+"?guia="+item.id} aria-current={tab===item.id?"page":undefined}
        className={`rounded-xl border px-3 py-2 text-sm font-semibold ${tab===item.id?"border-brand-soft bg-brand-tint text-brand-text":"border-transparent hover:border-border"}`}>{item.label}</Link>)}
    </nav>
    {tab==="agenda"&&<>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[{title:"Atendimentos hoje",value:appointments.filter(a=>dayIsoInTz(new Date(a.starts),settings.timezone)===today&&a.status!=="cancelled").length,icon:CalendarDays},
          {title:"Aguardando atendimento",value:appointments.filter(a=>a.status==="arrived").length,icon:Clock3},
          {title:"Profissionais ativos",value:professionals.filter(p=>p.active).length,icon:UsersRound}].map(({title,value,icon:Icon})=>
          <div className="flex items-center gap-3 rounded-2xl border bg-card p-4" key={title}><span className="rounded-xl bg-brand-tint p-3 text-brand-text"><Icon size={18} aria-hidden/></span><div><strong className="text-2xl">{value}</strong><p className="text-sm text-text-2">{title}</p></div></div>)}
      </div>
      <form action={path} className="flex max-w-xl items-end gap-2">
        <ScheduleLabel title={"Buscar "+personLabel.toLowerCase()}><input className={input} name="busca" defaultValue={search} placeholder="Nome no CRM"/></ScheduleLabel>
        <button className="min-h-10 rounded-xl border px-3 text-sm font-semibold">Buscar</button>
      </form>
      {record&&<ScheduleBlock title={record.customer+" · "+record.service}>
        <p className="text-sm text-text-2">{dateTime.format(new Date(record.starts))} · {record.professional}{record.location?" · "+record.location:""}</p>
        <div className="flex flex-wrap gap-3"><span className={soft}>{appointmentLabels[record.status]}</span>
          {permissions&&<Link className="text-sm underline" href={"/contacts?contato="+encodeURIComponent(record.contactId)}>Abrir contato</Link>}
          {canUseModule(actor,"finance")&&<Link className="inline-flex items-center gap-1 text-sm underline" href="/recorrencias"><CircleDollarSign size={14} aria-hidden/> Financeiro</Link>}
        </div>
        {editable&&["booked","confirmed","arrived"].includes(record.status)&&<Operation op="state" label="Atualizar situação">
          <input type="hidden" name="record" value={record.id}/>
          <ScheduleLabel title="Situação"><select className={input} name="status" defaultValue={record.status}>
            {(record.status==="arrived"?["arrived","done","cancelled"]:record.status==="confirmed"?["confirmed","arrived","done","no_show","cancelled"]:Object.keys(appointmentLabels)).map(state=>
              <option key={state} value={state}>{appointmentLabels[state as keyof typeof appointmentLabels]}</option>)}
          </select></ScheduleLabel>
        </Operation>}
        {onAppointment?.(record)}
      </ScheduleBlock>}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <ScheduleBlock title={module==="clinic"?"Consultas e retornos":"Agenda de atendimentos"}>
          {appointments.length?<ul className="divide-y">{appointments.map(item=><li key={item.id}><Link href={appointmentLink(item.id)} className="flex items-center justify-between gap-3 py-3">
            <span className="min-w-0"><strong className="break-words">{item.customer} · {item.service}</strong><small className="block text-text-2">{dateTime.format(new Date(item.starts))} · {item.professional}{item.location?" · "+item.location:""}</small></span>
            <span className="flex shrink-0 items-center gap-2"><span className={soft}>{appointmentLabels[item.status]}</span><ChevronRight size={15} aria-hidden/></span>
          </Link></li>)}</ul>:<p className="text-sm text-text-2">Nenhum atendimento para exibir.</p>}
        </ScheduleBlock>
        {editable&&permissions&&<ScheduleBlock title={module==="clinic"?"Agendar consulta":"Novo horário"}>
          <Operation op="book" label="Confirmar agendamento">
            {contactPicker}
            <ScheduleLabel title={personal?"Barbeiro":"Profissional"}><select className={input} name="professional" required><option value="">Selecione</option>
              {professionals.filter(p=>p.active).map(p=><option key={p.id} value={p.id}>{p.name}{p.location?" · "+p.location:""}</option>)}
            </select></ScheduleLabel>
            {servicePicker}
            <div className="grid gap-3 sm:grid-cols-2"><ScheduleLabel title="Data"><input name="day" type="date" className={input} min={today} defaultValue={today} required/></ScheduleLabel>
            <ScheduleLabel title="Horário"><input name="time" type="time" className={input} required/></ScheduleLabel></div>
            {personal&&<ScheduleLabel title="Pacote, se houver"><select name="packageId" className={input}><option value="">Sem pacote</option>
              {packages.filter(p=>p.status==="active"&&p.used<p.total&&(!p.expires||p.expires>=today)).map(p=><option key={p.id} value={p.id}>{p.customer} · {p.service} · {p.total-p.used} no saldo</option>)}
            </select></ScheduleLabel>}
            <p className="text-xs text-text-2">Fuso da operação · {settings.timezone}</p>
          </Operation>
        </ScheduleBlock>}
      </div>
    </>}
    {tab==="cadastros"&&<div className="grid items-start gap-4 lg:grid-cols-2">
      <ScheduleBlock title={personal?"Barbeiros":"Profissionais"}>
        {editable&&<Operation op="professional" label="Cadastrar profissional">
          <ScheduleLabel title="Nome do profissional"><input name="name" className={input} required/></ScheduleLabel>
          <ScheduleLabel title={module==="clinic"?"Especialidade":"Especialidade ou função"}><input name="specialization" className={input}/></ScheduleLabel>
          <ScheduleLabel title="Unidade ou sala"><input name="location" className={input}/></ScheduleLabel>
          <div className="grid gap-3 sm:grid-cols-2"><ScheduleLabel title="Abre às"><input name="opens" className={input} type="time" defaultValue="09:00" required/></ScheduleLabel>
          <ScheduleLabel title="Fecha às"><input name="closes" className={input} type="time" defaultValue="18:00" required/></ScheduleLabel></div>
          <div className="flex flex-wrap gap-2">{days.map(([value,day])=><label key={value} className="flex items-center gap-1 text-sm">
            <input name="weekday" type="checkbox" value={value} defaultChecked={value!=="7"}/>{day}
          </label>)}</div>
        </Operation>}
        <ul className="divide-y">{professionals.map(p=><li className="flex flex-wrap items-center justify-between gap-2 py-3" key={p.id}>
          <div><strong>{p.name}</strong><p className="text-sm text-text-2">{[p.specialization,p.location,p.opens.slice(0,5)+"–"+p.closes.slice(0,5),p.active?"":"Inativo"].filter(Boolean).join(" · ")}</p></div>
          {editable&&<Operation op="active" label={p.active?"Desativar profissional":"Reativar profissional"} secondary>
            <input type="hidden" name="kind" value="professional"/><input type="hidden" name="id" value={p.id}/><input type="hidden" name="active" value={String(!p.active)}/>
          </Operation>}
        </li>)}</ul>
      </ScheduleBlock>
      <ScheduleBlock title={module==="clinic"?"Tipos de consulta":"Serviços"}>
        {editable&&<Operation op="service" label={module==="clinic"?"Cadastrar tipo de consulta":"Cadastrar serviço"}>
          <ScheduleLabel title={module==="clinic"?"Nome da consulta":"Nome do serviço"}><input name="name" className={input} required/></ScheduleLabel>
          <div className="grid gap-3 sm:grid-cols-2"><ScheduleLabel title="Duração em minutos"><input name="duration" className={input} type="number" min={5} max={480} defaultValue={30} required/></ScheduleLabel>
          <ScheduleLabel title="Valor (R$)"><input name="price" className={input} type="number" min={0} step=".01" required/></ScheduleLabel></div>
        </Operation>}
        <ul className="divide-y">{services.map(s=><li className="flex flex-wrap items-center justify-between gap-2 py-3" key={s.id}>
          <div><strong>{s.name}</strong><p className="text-sm text-text-2">{s.duration} min · {money.format(s.price/100)}{s.active?"":" · Inativo"}</p></div>
          {editable&&<Operation op="active" label={s.active?"Desativar serviço":"Reativar serviço"} secondary>
            <input type="hidden" name="kind" value="service"/><input type="hidden" name="id" value={s.id}/><input type="hidden" name="active" value={String(!s.active)}/>
          </Operation>}
        </li>)}</ul>
      </ScheduleBlock>
    </div>}
    {tab==="pacotes"&&personal&&<div className="grid items-start gap-4 lg:grid-cols-2">
      <ScheduleBlock title="Pacotes de cortes">
        {packages.length?<ul className="divide-y">{packages.map(p=><li className="flex flex-wrap items-center justify-between gap-2 py-3" key={p.id}>
          <div><strong>{p.customer} · {p.service}</strong><p className="text-sm text-text-2">{p.used}/{p.total} utilizados{p.expires?" · Até "+isoDate(p.expires):""}{p.status==="cancelled"?" · Cancelado":""}</p></div>
          {editable&&p.status!=="cancelled"&&<Operation op="cancelPackage" label="Cancelar pacote" secondary><input type="hidden" name="record" value={p.id}/></Operation>}
        </li>)}</ul>:<p className="text-sm text-text-2">Nenhum pacote registrado.</p>}
      </ScheduleBlock>
      {editable&&permissions&&<ScheduleBlock title="Novo pacote"><Operation op="package" label="Registrar pacote">
        {contactPicker}{servicePicker}<ScheduleLabel title="Quantidade de cortes"><input className={input} type="number" name="total" min={1} max={500} required /></ScheduleLabel>
        <ScheduleLabel title="Válido até, se houver"><input className={input} type="date" name="expires" min={today}/></ScheduleLabel>
      </Operation></ScheduleBlock>}
    </div>}
    {extraTab&&tab===extraTab.id&&extra}
  </main>;
}
