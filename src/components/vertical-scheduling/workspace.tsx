import type { ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, ChevronRight, Clock3, UsersRound } from "lucide-react";
import { BusinessWorkspace, BusinessNavigation, BusinessMetric, BusinessSummary, BusinessSection } from "@/components/ui/business-workspace";
import { Button } from "@/components/ui/button";
import { ActionForm } from "@/components/automation/action-form";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { addDaysISO, dayIsoInTz, timeInTz } from "@/lib/time/slots";
import { verticalCatalog } from "@/lib/verticals";
import { agendaEnabled } from "@/server/agenda/flag";
import { getSettings } from "@/server/agenda/settings";
import { asaasEnabled } from "@/server/asaas/access";
import { manageSchedule } from "@/server/vertical-scheduling/actions";
import {
  appointmentLabels, scheduleAppointments, scheduleCatalog, scheduleContacts, scheduleCounts, schedulePackages,
  transitions, type AppointmentRow, type AppointmentState, type ScheduleModule,
} from "@/server/vertical-scheduling/service";
import { agendaLink, dayBounds, packageBalance, safeDay, safeId, safeText, type ScheduleQuery } from "./filters";
import { empty, money, muted, ScheduleLabel, scheduleInputClass as input, SearchField, textLink } from "./fields";
import { Booking } from "./booking";
import { ScheduleCatalog } from "./catalog";
import { BarberPackages } from "./packages";

export { BusinessSection as ScheduleBlock };
export { ScheduleLabel, scheduleInputClass } from "./fields";
export type { ScheduleQuery } from "./filters";

type ScheduleProps = {
  actor:SessionContext; module:ScheduleModule; query:ScheduleQuery;
  onAppointment?:(record:AppointmentRow)=>ReactNode;
};
const badge="rounded-lg border border-brand-soft bg-brand-tint px-2 py-1 text-xs font-semibold text-brand-text";

async function ScheduleAgenda({actor,module,query,onAppointment}:ScheduleProps) {
  const org=actor.organizationId, path=verticalCatalog[module].path;
  const editable=canUseModule(actor,module,true);
  const permissions=canUseModule(actor,"contacts");
  const canCreate=editable && permissions;
  const barber=module==="barber";
  const search=safeText(query.busca);
  const contact=permissions?safeText(query.contato,160):"";
  const day=safeDay(query.dia);
  const professional=safeId(query.equipe);
  const status=Object.hasOwn(appointmentLabels,safeText(query.situacao))?safeText(query.situacao) as AppointmentState:undefined;
  const id=safeId(query.atendimento);
  const packId=barber && canCreate?safeId(query.pacote):undefined;
  const {timezone}=await getSettings(org);
  const now=new Date(), today=dayIsoInTz(now,timezone);
  const [catalog,contacts,appointments,packages,selected,counts,selectedPack]=await Promise.all([
    scheduleCatalog(org,module),
    canCreate || (permissions && contact)?scheduleContacts(org,search,contact):[],
    scheduleAppointments(org,module,{search,contact,status,professional,...dayBounds(day,timezone)}),
    barber && canCreate?schedulePackages(org,module,contact,{search}):[],
    id?scheduleAppointments(org,module,{id}):[],
    scheduleCounts(org,module,today,timezone),
    packId?schedulePackages(org,module,contact,{id:packId}):[],
  ]);
  const record=selected[0];
  const dateTime=new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:timezone});
  const services=catalog.services.filter(item=>item.active);
  const professionals=catalog.professionals.filter(item=>item.active);
  const params={...(contact?{contato:contact}:{}),...(search?{busca:search}:{}),...(status?{situacao:status}:{}),
    ...(day?{dia:day}:{}),...(professional?{equipe:professional}:{})};
  const href=(extra:Record<string,string>={})=>path+"?"+new URLSearchParams({guia:"agenda",...params,...extra});
  const future=record && new Date(record.starts)>now;
  const changes=record?transitions[record.status].filter(item=>!future||!["done","no_show"].includes(item)):[];
  const bookingDay=day && day>=today ? day : today;
  const pack=selectedPack[0];
  const initial={
    day:bookingDay,contact:contact||pack?.contactId||"",
    service:pack?.serviceId??services.find(item=>item.id===query.servico)?.id??"",
    professional:professionals.find(item=>item.id===(query.profissional||professional))?.id??"",
    packageId:pack?.id??"",
  };
  const invalidPack=barber && query.pacote && (!pack || !packageBalance(pack,bookingDay).available ||
    !contacts.some(item=>item.id===pack.contactId) || !services.some(item=>item.id===pack.serviceId));
  return <>
    <BusinessSummary>
      <BusinessMetric label="Atendimentos hoje" value={counts.today} icon={CalendarDays}/>
      <BusinessMetric label="Aguardando atendimento" value={counts.waiting} icon={Clock3} attention={counts.waiting>0}/>
      <BusinessMetric label="Profissionais ativos" value={professionals.length} icon={UsersRound}/>
    </BusinessSummary>
    <form action={path} className="flex flex-wrap items-end gap-2 [&>label]:flex-[1_1_11rem]">
      <input type="hidden" name="guia" value="agenda"/>
      {contact?<input type="hidden" name="contato" value={contact}/>:
        <ScheduleLabel title={barber?"Buscar cliente":"Buscar paciente"}><SearchField value={search} placeholder="Nome no CRM"/></ScheduleLabel>}
      <ScheduleLabel title="Dia"><input key={day} type="date" className={input} name="dia" defaultValue={day}/></ScheduleLabel>
      <ScheduleLabel title={barber?"Barbeiro":"Profissional"}>
        <select key={professional} className={input} name="equipe" defaultValue={professional??""}>
          <option value="">Todos</option>
          {catalog.professionals.map(item=><option key={item.id} value={item.id}>
            {item.name}{item.location?" · "+item.location:""}{item.active?"":" (inativo)"}
          </option>)}
        </select>
      </ScheduleLabel>
      <ScheduleLabel title="Situação">
        <select className={input} key={status} name="situacao" defaultValue={status??""}>
          <option value="">Todas</option>
          {Object.entries(appointmentLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
      </ScheduleLabel>
      <Button variant="outline">Filtrar</Button>
      {Object.keys(params).length>0 && <Link className={textLink} href={path}>Limpar filtros</Link>}
    </form>
    {contact && <p className={muted}>Exibindo somente os atendimentos {contacts[0]?"de "+contacts[0].name:"do contato selecionado"}.{" "}
      <Link className={textLink} href={path}>Selecionar outro contato</Link></p>}
    {query.atendimento && !record && <p className={empty}>Atendimento indisponível. <Link className={textLink} href={href()}>Voltar à lista</Link></p>}
    {record && <BusinessSection key={record.id} id="atendimento" title={record.customer+" · "+record.service}
      actions={<Link href={href()} className={textLink}>Fechar detalhes</Link>}>
      <div className="flex flex-wrap items-center gap-3">
        <span className={badge}>{appointmentLabels[record.status]}</span>
        <span className="text-sm font-medium">{dateTime.format(new Date(record.starts))} às {timeInTz(new Date(record.ends).toISOString(),timezone)}</span>
        <span className={muted}>{record.professional}{record.location?" · "+record.location:""}</span>
        <span className={muted}>{record.packageId?"Incluído no pacote":money.format(record.price/100)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        {permissions && <Link className={textLink} href={"/contacts?contato="+encodeURIComponent(record.contactId)}>Abrir contato</Link>}
        {agendaEnabled() && canUseModule(actor,"calendar") && record.status!=="cancelled" &&
          <Link className={textLink} href={agendaLink(module,dayIsoInTz(new Date(record.starts),timezone),record.id)}>Ver na Agenda</Link>}
        {permissions && canUseModule(actor,"finance") && asaasEnabled() &&
          <Link className={textLink} href={"/contacts/"+encodeURIComponent(record.contactId)+"/faturamento"}>Dados de faturamento</Link>}
        {barber && record.packageId && <Link className={textLink} href={path+"?guia=pacotes&pacote="+record.packageId+"#pacote"}>Abrir pacote</Link>}
        {onAppointment?.(record)}
        {canCreate && <Link className={textLink} href={path+"?"+new URLSearchParams({guia:"agenda",contato:record.contactId,
          servico:record.serviceId,profissional:record.professionalId})+"#agendar"}>Agendar novo horário</Link>}
      </div>
      {editable && changes.length>0 && <div className="max-w-md">
        <ActionForm key={record.status} action={manageSchedule.bind(null,module)} label="Atualizar situação">
          <input type="hidden" name="op" value="state"/><input type="hidden" name="record" value={record.id}/>
          <ScheduleLabel title="Nova situação"><select className={input} name="status" required defaultValue="">
            <option value="">Selecione a nova situação</option>
            {changes.map(state=><option key={state} value={state}>{appointmentLabels[state]}</option>)}
          </select></ScheduleLabel>
          {future && <p className={muted}>A conclusão e a falta ficam disponíveis a partir do horário marcado.</p>}
        </ActionForm>
      </div>}
    </BusinessSection>}
    <div className={canCreate?"grid items-start gap-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]":undefined}>
      <BusinessSection title={barber?"Agenda de atendimentos":"Consultas e retornos"}
        actions={<div className="flex flex-wrap gap-3">
          <Link className={textLink} href={href({dia:today})}>Hoje</Link>
          <Link className={textLink} href={href({dia:addDaysISO(today,1)})}>Amanhã</Link>
          {canCreate && <a href="#agendar" className={textLink}>Novo horário</a>}
        </div>}>
        {!day && !contact && <p className={muted}>Próximos horários e últimos 30 dias. Selecione um dia para consultar outras datas.</p>}
        {appointments.length?<ul className="divide-y">{appointments.map(item=><li key={item.id}>
          <Link href={href({atendimento:item.id})+"#atendimento"} aria-current={item.id===id?"true":undefined}
            className="flex flex-wrap items-center justify-between gap-2 py-3 aria-current:bg-brand-tint sm:flex-nowrap">
            <span className="min-w-0"><strong>{item.customer} · {item.service}</strong>
              <small className="block text-text-2">{dateTime.format(new Date(item.starts))} · {item.professional}{item.location?" · "+item.location:""}</small>
            </span>
            <span className="flex shrink-0 items-center gap-2"><span className={badge}>{appointmentLabels[item.status]}</span><ChevronRight size={15} aria-hidden/></span>
          </Link>
        </li>)}</ul>:<p className={empty}>{Object.keys(params).length?"Nenhum atendimento com estes filtros.":"Nenhum atendimento neste período."}</p>}
        {!day && appointments.length===250 && <p className={muted}>Exibindo 250 atendimentos. Filtre por dia ou profissional para consultar outros.</p>}
      </BusinessSection>
      {canCreate && <BusinessSection id="agendar" title={barber?"Novo horário":"Agendar consulta"}>
        {!professionals.length || !services.length ? <p className={empty}>Ative um profissional e {barber?"um serviço":"um tipo de consulta"} em{" "}
          <Link href={path+"?guia=cadastros"} className={textLink}>Profissionais e serviços</Link>.</p> :
          invalidPack ? <p className={empty}>Pacote indisponível para este agendamento. <Link href={path+"?guia=pacotes"} className={textLink}>Consultar pacotes</Link></p> :
          !contacts.length ? <p className={empty}>Nenhum contato disponível. <Link href="/contacts" className={textLink}>Abrir contatos</Link></p> :
          <>
            {contacts.length===120 && <p className={muted}>Use a busca pelo nome para localizar outros contatos.</p>}
            <Booking key={JSON.stringify([search,initial])} module={module} initial={initial} contacts={contacts}
              professionals={professionals} services={services} packages={pack && !packages.some(item=>item.id===pack.id)?[pack,...packages]:packages}
              today={today} last={addDaysISO(today,30)} timezone={timezone}/>
          </>}
      </BusinessSection>}
    </div>
  </>;
}

export async function ScheduleWorkspace({actor,module,query,header,extraTab,onAppointment,extra}:ScheduleProps & {
  header:ReactNode; extraTab?:{id:string;label:string}; extra?:ReactNode;
}) {
  const {path,name}=verticalCatalog[module];
  const nav=[{id:"agenda",label:"Agenda"},{id:"cadastros",label:"Profissionais e serviços"},
    ...(module==="barber"?[{id:"pacotes",label:"Pacotes"}]:[]),...(extraTab?[extraTab]:[])];
  const tab=nav.find(item=>item.id===query.guia)?.id??"agenda";
  return <BusinessWorkspace>
    {header}
    <BusinessNavigation label={"Seções de "+name}>
      {nav.map(item=><Link key={item.id} href={path+"?guia="+item.id} aria-current={tab===item.id?"page":undefined}>{item.label}</Link>)}
    </BusinessNavigation>
    {tab==="agenda" && <ScheduleAgenda actor={actor} module={module} query={query} onAppointment={onAppointment}/>}
    {tab==="cadastros" && <ScheduleCatalog module={module} editable={canUseModule(actor,module,true)}
      catalog={await scheduleCatalog(actor.organizationId,module)} search={safeText(query.busca)}/>}
    {tab==="pacotes" && module==="barber" && <BarberPackages actor={actor} query={query} timezone={(await getSettings(actor.organizationId)).timezone}/>}
    {tab===extraTab?.id && extra}
  </BusinessWorkspace>;
}
