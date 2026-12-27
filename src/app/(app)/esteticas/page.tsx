import { BusinessWorkspace, BusinessNavigation, BusinessMetric, BusinessSummary } from "@/components/ui/business-workspace";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, CalendarDays, ChevronRight, ClipboardList, HeartHandshake, Sparkles, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { businessSchedule } from "@/lib/business-agenda";
import { agendaLink, dayBounds, safeDay, safeId, safeText } from "@/components/vertical-scheduling/filters";
import { empty } from "@/components/vertical-scheduling/fields";
import { PurchaseContact } from "./purchase";
import { bookingRange } from "./booking-range";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { addDaysISO, dayIsoInTz } from "@/lib/time/slots";
import { PageHeader } from "@/components/ui/page-header";
import { agendaEnabled } from "@/server/agenda/flag";
import { computeAvailability } from "@/server/agenda/availability";
import { getSettings } from "@/server/agenda/settings";
import { scheduleContacts } from "@/server/vertical-scheduling/service";
import { asaasEnabled } from "@/server/asaas/access";
import { tasksEnabled } from "@/server/tasks/access";
import {
  aestheticsAppointments, aestheticsCatalog, aestheticsEnabled, aestheticsPackages, aestheticsRequestId,
  aestheticsSummary, appointmentStatuses, packageStatuses, type AppointmentStatus, type PackageStatus,
} from "@/server/aesthetics/service";
import { AestheticsCatalog } from "./catalog";
import { Field, Operation, Section, Status, field, grid, money, muted, panel, shortDate, smallLink } from "./forms";

const path = "/esteticas";
const pages = { overview:"Visão geral", appointments:"Atendimentos", packages:"Pacotes de clientes", catalog:"Catálogo" } as const;
type PageTab = keyof typeof pages;
type Package = Awaited<ReturnType<typeof aestheticsPackages>>[number];
type Appointment = Awaited<ReturnType<typeof aestheticsAppointments>>[number];

function href(tab: PageTab, rest: Record<string,string> = {}) {
  return path + "?" + new URLSearchParams({ guia:tab,...rest });
}

function FollowUp({ id, source, today }: { id:string;source:"package"|"appointment";today:string }) {
  return <Operation op="followup" id={id} label="Criar tarefa de retorno">
    <input type="hidden" name="source" value={source}/>
    <Field label="Data do retorno às 9h"><input className={field} name="dueOn" type="date" min={today} defaultValue={addDaysISO(today,1)} required/></Field>
  </Operation>;
}

function PackRow({ pack,params }: { pack:Package;params?:Record<string,string> }) {
  return <li><Link href={href("packages",{ ...params,pacote:pack.id })+"#pacote"} className="flex flex-wrap items-center justify-between gap-3 rounded-lg py-3 hover:bg-muted">
    <div className="min-w-0"><strong className="break-words">{pack.customer}</strong>
      <p className={muted}>{pack.name} · {pack.used}/{pack.total} usadas · validade {shortDate(pack.expiresOn)}</p></div>
    <span className="inline-flex items-center gap-2"><Status tone={pack.status==="active"?"good":pack.status==="expired"?"attention":"neutral"}>{packageStatuses[pack.status]}</Status><ChevronRight size={16} aria-hidden /></span>
  </Link></li>;
}

function VisitRow({ visit, date,params }: { visit:Appointment;date:Intl.DateTimeFormat;params?:Record<string,string> }) {
  return <li><Link href={href("appointments",{ ...params,atendimento:visit.id })+"#atendimento"} className="flex flex-wrap items-center justify-between gap-3 rounded-lg py-3 hover:bg-muted">
    <div className="min-w-0"><strong className="break-words">{visit.customer}</strong>
      <p className={muted}>{visit.kind==="evaluation"?"Avaliação · ":""}{visit.procedure} · {visit.professional} · {date.format(new Date(visit.startsAt))}</p></div>
    <span className="inline-flex items-center gap-2"><Status tone={visit.status==="realizada"?"good":visit.status==="no_show"?"attention":"neutral"}>{appointmentStatuses[visit.status]}</Status><ChevronRight size={16} aria-hidden /></span>
  </Link></li>;
}

export default async function Esteticas({ searchParams }: {
  searchParams:Promise<{ guia?:string;q?:string;dia?:string;pacote?:string;atendimento?:string;situacao?:string;tipo?:string;data?:string;contato?:string }>;
}) {
  const session = await getSessionOrNull();
  if (!session || !canUseModule(session,"aesthetics") || needsConversationFilter(session) ||
    !await aestheticsEnabled(session.organizationId)) notFound();
  const org = session.organizationId, query = await searchParams, sql = getSql();
  const tab = Object.hasOwn(pages,safeText(query.guia)) ? safeText(query.guia) as PageTab : "overview";
  const canEdit = canUseModule(session,"aesthetics",true);
  const contacts = canUseModule(session,"contacts");
  const pipeline = canUseModule(session,"pipeline");
  const finance = asaasEnabled() && canUseModule(session,"finance");
  const agenda = agendaEnabled() && canUseModule(session,"calendar");
  const canBook = canEdit && agenda && canUseModule(session,"calendar",true);
  const canReturn = canEdit && contacts && canUseModule(session,"tasks",true) && await tasksEnabled(org);
  const settings = await getSettings(org);
  const { timezone } = settings;
  const today = dayIsoInTz(new Date(), timezone);
  const last = addDaysISO(today,settings.maxDaysAhead);
  const search = safeText(query.q);
  const filterDay = tab==="appointments" ? safeDay(query.data) : undefined;
  const contactId = contacts ? safeText(query.contato,160) : "";
  const packId = safeId(query.pacote);
  const visitId = safeId(query.atendimento);
  const status = safeText(query.situacao);
  const low = status==="low" && tab==="packages";
  const packageStatus=Object.hasOwn(packageStatuses,status)?status as PackageStatus:undefined;
  const appointmentStatus=Object.hasOwn(appointmentStatuses,status)?status as AppointmentStatus:undefined;
  const kind=query.tipo==="evaluation" || query.tipo==="session"?query.tipo:undefined;
  const unconverted=query.tipo==="unconverted";
  const params={...(search?{q:search}:{}),...(status?{situacao:status}:{}),...(filterDay?{data:filterDay}:{}),
    ...(contactId?{contato:contactId}:{}),...(kind?{tipo:kind}:unconverted?{tipo:"unconverted"}:{})};
  const [catalog, list, appointments, summary, customerChoices, selected, visit, history] = await Promise.all([
    aestheticsCatalog(org),
    tab === "appointments" || tab === "catalog" ? [] : aestheticsPackages(org,today,tab==="overview"?{low:true}:{
      search,contactId,status:packageStatus,low,
    }),
    tab === "packages" || tab === "catalog" ? [] : aestheticsAppointments(org,tab==="overview"?{status:"agendada"}:{
      search,contactId,status:appointmentStatus,kind,unconverted,...dayBounds(filterDay,timezone),
    }),
    tab === "overview" ? aestheticsSummary(org,today) : null,
    contacts && ((canBook && tab==="appointments" && !query.pacote) || (canEdit && tab==="packages")) ? scheduleContacts(org,search,contactId) : [],
    packId && (tab==="packages"||tab==="appointments") ? aestheticsPackages(org,today,{id:packId}).then(r=>r[0]??null) : null,
    visitId && tab==="appointments" ? aestheticsAppointments(org,{id:visitId}).then(r=>r[0]??null) : null,
    packId && tab==="packages" ? aestheticsAppointments(org,{packageId:packId}) : [],
  ]);
  const range=bookingRange(today,last,safeDay(query.dia),selected);
  const chosenDay=range.day;
  const procedure=selected && catalog.procedures.find(item=>item.active && item.id===selected.procedureId);
  const bookable=!query.pacote || !!(selected && range.available && procedure && procedure.duration<=settings.slotMinutes);
  const [leadChoices,slots]=await Promise.all([
    canEdit && pipeline && contacts && tab==="packages" && customerChoices.length ? sql<{id:string;contact:string;stage:string}[]>`
      select l.id,l.contact_id as contact,s.name as stage from lead l
      join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
      where l.organization_id=${org} and l.removed_from_funnel_at is null
        and l.contact_id=any(${sql.array(customerChoices.map(item=>item.id))}::text[])
      order by l.contact_id,l.id` : null,
    canBook && contacts && tab==="appointments" && bookable ? computeAvailability(org,{ fromISO:chosenDay,toISO:chosenDay,settings }) : [],
  ]);

  const date = new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:timezone});
  const activeProcedures = catalog.procedures.filter(item=>item.active);
  const activeProfessionals = catalog.professionals.filter(item=>item.active);
  const activeOffers = catalog.offers.filter(item=>item.active && item.procedureActive);
  const customerField = <Field label="Cliente"><select className={field} name="contactId" defaultValue={contactId} required>
    <option value="">Selecione um contato</option>{customerChoices.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
  </select></Field>;

  return <BusinessWorkspace>
    <PageHeader businessModule icon={Sparkles} title="Estéticas" description="Acompanhe avaliações, procedimentos e sessões dos seus clientes." />
    <BusinessNavigation label="Seções de Estéticas">
      {(Object.entries(pages) as [PageTab,string][]).map(([id,label])=><Link key={id} href={href(id)}
        aria-current={id===tab?"page":undefined}>{label}</Link>)}
    </BusinessNavigation>

    {tab==="overview" && summary && <>
      <BusinessSummary>
        {[{label:"Pacotes ativos",value:summary.active,icon:Wallet},{label:"Pacotes com 1 sessão restante",value:summary.low,icon:ClipboardList},
          {label:"Atendimentos futuros",value:summary.future,icon:CalendarDays},{label:"Avaliações sem pacote",value:summary.evaluation,icon:HeartHandshake}].map(({label,value,icon:Icon})=>
          <BusinessMetric key={label} label={label} value={value} icon={Icon} attention={label === "Pacotes com 1 sessão restante" && value > 0}/>)}
      </BusinessSummary>
      {canEdit && (!activeProfessionals.length || !activeProcedures.length) && <p className={empty}>
        Cadastre profissionais e procedimentos no <Link className={smallLink} href={href("catalog")}>Catálogo</Link> para começar a agendar.
      </p>}
      <div className={grid}>
        <Section title="Próximos atendimentos">
          {appointments.some(item=>item.status==="agendada"&&new Date(item.startsAt)>=new Date()) ?
            <ul className="divide-y">{appointments.filter(item=>item.status==="agendada"&&new Date(item.startsAt)>=new Date())
              .slice(0,6).map(item=><VisitRow key={item.id} visit={item} date={date}/>)}</ul> :
            <p className={muted}>Nenhum atendimento futuro na agenda.</p>}
          <div className="flex flex-wrap gap-3">
            <Link href={href("appointments")} className={smallLink}>Ver atendimentos <ArrowUpRight size={15} aria-hidden/></Link>
            {summary.evaluation>0 && <Link href={href("appointments",{tipo:"unconverted"})} className={smallLink}>Ver avaliações sem pacote</Link>}
          </div>
        </Section>
        <Section title="Pacotes para acompanhar">
          {list.length ?
            <ul className="divide-y">{list.slice(0,6)
              .map(item=><PackRow key={item.id} pack={item}/>)}</ul> :
            <p className={muted}>Nenhum pacote ativo com saldo próximo do fim.</p>}
          <div className="flex flex-wrap gap-3">
            <Link href={href("packages")} className={smallLink}>Ver pacotes <ArrowUpRight size={15} aria-hidden/></Link>
            {summary.low>0 && <Link href={href("packages",{situacao:"low"})} className={smallLink}>Ver com 1 sessão restante</Link>}
          </div>
        </Section>
      </div>
    </>}

    {tab==="catalog" && <AestheticsCatalog catalog={catalog} edit={canEdit} search={search}/>}

    {(tab==="appointments"||tab==="packages") && <form action={path} className="flex flex-wrap items-end gap-2 [&>label]:flex-[1_1_11rem]">
      <input type="hidden" name="guia" value={tab}/>
      {packId && tab==="appointments" && <input type="hidden" name="pacote" value={packId}/>}
      {chosenDay!==today && <input type="hidden" name="dia" value={chosenDay}/>}
      <Field label="Buscar cliente"><input type="search" maxLength={100} className={field} name="q" defaultValue={search} placeholder="Nome do contato"/></Field>
      {tab==="appointments" && <>
        <Field label="Dia do histórico"><input type="date" name="data" className={field} defaultValue={filterDay}/></Field>
        <Field label="Tipo"><select className={field} name="tipo" defaultValue={unconverted?"unconverted":kind??""}>
          <option value="">Todos</option><option value="evaluation">Avaliações</option><option value="session">Sessões</option>
          <option value="unconverted">Avaliações sem pacote</option>
        </select></Field>
      </>}
      <Field label="Situação"><select className={field} name="situacao" defaultValue={status}>
        <option value="">Todas</option>
        {Object.entries(tab==="appointments"?appointmentStatuses:packageStatuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}
        {tab==="packages" && <option value="low">1 sessão restante</option>}
      </select></Field>
      <Button variant="outline">Filtrar</Button>
      {Object.keys(params).length>0 && <Link href={href(tab)} className={smallLink}>Limpar filtros</Link>}
    </form>}
    {(tab==="packages" || tab==="appointments") && query.pacote && !selected &&
      <p className={empty}>Pacote indisponível. <Link className={smallLink} href={href("packages")}>Consultar pacotes</Link></p>}

    {tab==="packages" && <>
      {selected && <Section id="pacote" key={selected.id} title={selected.customer} actions={<Link href={href("packages",params)} className={smallLink}>Fechar detalhes</Link>}>
        <div className="flex flex-wrap items-center gap-2">
          <strong>{selected.name}</strong><Status tone={selected.status==="active"?"good":"neutral"}>{packageStatuses[selected.status]}</Status>
        </div>
        <p className={muted}>{selected.procedure} · {money.format(selected.price/100)} · {shortDate(selected.startsOn)} a {shortDate(selected.expiresOn)}</p>
        <p className="text-sm">{selected.used} usadas · {selected.reserved} reservadas · <strong>{["active","scheduled"].includes(selected.status)?selected.balance:0} livres</strong> de {selected.total} sessões</p>
        <div className="flex flex-wrap items-center gap-4">
          {contacts && <Link href={"/contacts?contato="+encodeURIComponent(selected.contactId)} className={smallLink}>Abrir ficha</Link>}
          {pipeline && selected.leadId && <Link href={"/pipeline?oferta="+encodeURIComponent(selected.leadId)} className={smallLink}>Abrir negociação</Link>}
          {finance && selected.leadId && <Link href={"/pipeline/"+encodeURIComponent(selected.leadId)+"/cobrancas"} className={smallLink}>Ver cobranças</Link>}
          {agenda && selected.status==="active" && <Link href={businessSchedule("aesthetics",selected.expiresOn)} className={smallLink}>Ver vencimento na Agenda</Link>}
          {canBook && contacts && selected.status!=="expired" && selected.status!=="cancelled" && selected.balance>0 &&
            <Link href={href("appointments",{pacote:selected.id})} className={smallLink}>Agendar sessão do pacote</Link>}
        </div>
        {history.length>0 && <ul className="divide-y" aria-label="Atendimentos do pacote">
          {history.map(item=><VisitRow key={item.id} visit={item} date={date}/>)}
        </ul>}
        {canEdit && selected.reserved>0 && <p className={muted}>Para cancelar o pacote, conclua ou cancele as sessões reservadas.</p>}
        <div className={grid}>
          {canReturn && <FollowUp id={selected.id} source="package" today={today}/>}
          {canEdit && selected.status!=="cancelled" && selected.reserved===0 &&
            <details className="rounded-xl border p-3">
              <summary className="cursor-pointer text-sm font-medium">Cancelar pacote</summary>
              <div className="mt-3"><Operation op="cancelPackage" id={selected.id} label="Confirmar cancelamento">
                <p className={muted}>O histórico será mantido e não será possível agendar novas sessões deste pacote.</p>
              </Operation></div>
            </details>}
        </div>
      </Section>}
      {canEdit && contacts && <details open={!list.length||!!contactId} className={panel}>
        <summary className="cursor-pointer font-semibold">Registrar pacote</summary>
        {!activeOffers.length ? <p className={muted}>Cadastre um modelo no <Link className={smallLink} href={href("catalog")}>Catálogo</Link>.</p> :
          !customerChoices.length ? <p className={empty}>Nenhum cliente disponível. <Link href="/contacts" className={smallLink}>Abrir contatos</Link></p> :
          <Operation op="purchase" label="Registrar contratação">
            <input type="hidden" name="requestId" value={aestheticsRequestId()}/>
            <div className="grid gap-3 sm:grid-cols-2">
              <PurchaseContact key={search+contactId} customers={customerChoices} leads={leadChoices} initial={contactId}/>
              <Field label="Modelo de pacote"><select name="offerId" className={field} required>
                <option value="">Selecione</option>{activeOffers.map(item=><option key={item.id} value={item.id}>{item.name} · {item.sessions} sessões · {money.format(item.price/100)}</option>)}
              </select></Field>
              <Field label="Início da validade"><input className={field} name="startsOn" type="date" defaultValue={today} required/></Field>
            </div>
          </Operation>}
      </details>}
      <Section title="Pacotes de clientes" actions={<span className={muted}>{list.length===150?"Até 150 registros":list.length}</span>}>
        {list.length ? <ul className="divide-y">{list.map(item=><PackRow key={item.id} pack={item} params={params}/>)}</ul> :
          <p className={muted}>Nenhum pacote encontrado.</p>}
      </Section>
    </>}

    {tab==="appointments" && <>
      {query.atendimento && !visit && <p className={empty}>Atendimento indisponível.</p>}
      {visit && <Section key={visit.id} id="atendimento" title={visit.customer} actions={<Link href={href("appointments",params)} className={smallLink}>Fechar detalhes</Link>}>
        <div className="flex flex-wrap items-center gap-2"><strong>{visit.procedure}</strong>
          <Status tone={visit.status==="realizada"?"good":visit.status==="no_show"?"attention":"neutral"}>{appointmentStatuses[visit.status]}</Status></div>
        <p className={muted}>{visit.professional} · {date.format(new Date(visit.startsAt))}</p>
        <div className="flex flex-wrap gap-4">
          {agenda && visit.status!=="cancelada" &&
            <Link href={agendaLink("meet",dayIsoInTz(new Date(visit.startsAt),timezone),visit.bookingId)} className={smallLink}>Ver na Agenda</Link>}
          {contacts && !visit.packageId && <Link href={href("packages",{contato:visit.contactId})} className={smallLink}>Pacotes do cliente</Link>}
          {contacts && <Link href={"/contacts?contato="+encodeURIComponent(visit.contactId)} className={smallLink}>Abrir ficha</Link>}
          {visit.packageId && <Link href={href("packages",{pacote:visit.packageId})} className={smallLink}>Abrir pacote</Link>}
        </div>
        {canBook && visit.status==="agendada" && <div className="flex flex-wrap gap-2">
          {new Date(visit.startsAt)<=new Date() && <>
            <Operation op="attendance" id={visit.id} label="Concluir atendimento"><input type="hidden" name="status" value="realizada"/></Operation>
            <Operation op="attendance" id={visit.id} label="Registrar falta"><input type="hidden" name="status" value="no_show"/></Operation>
          </>}
          <details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium text-danger-text">Cancelar atendimento</summary>
            <Operation op="attendance" id={visit.id} label="Confirmar cancelamento">
              <input type="hidden" name="status" value="cancelada"/>
              <p className={muted}>O horário será liberado na Agenda. O registro ficará no histórico.</p>
            </Operation>
          </details>
        </div>}
        {canBook && visit.status==="realizada" && visit.packageId &&
          <details className="rounded-xl border p-3"><summary className="cursor-pointer text-sm font-medium">Estornar sessão</summary>
            <div className="mt-3"><Operation op="attendance" id={visit.id} label="Cancelar e devolver a sessão">
              <input type="hidden" name="status" value="cancelada"/>
              <p className={muted}>O atendimento ficará cancelado no histórico e a sessão retornará ao saldo do pacote.</p>
            </Operation></div>
          </details>}
        {canReturn && <FollowUp id={visit.id} source="appointment" today={today}/>}
      </Section>}
      {canBook && contacts && selected && !bookable && <p className={empty}>
        {!range.available?"Sem saldo ou fora da validade no período disponível da Agenda.":!procedure?"Procedimento inativo.":"A duração do procedimento excede o intervalo da Agenda."}{" "}
        <Link className={smallLink} href={href("packages",{pacote:selected.id})}>Revisar pacote</Link>
      </p>}
      {canBook && contacts && bookable && <Section id="agendar" title={selected ? "Agendar sessão do pacote" : "Novo agendamento"}>
        {selected && <p className={muted}>{selected.customer} · {selected.name} · {selected.balance} sessões livres</p>}
        {!activeProcedures.length || !activeProfessionals.length ? <p className={muted}>
          Cadastre profissionais e procedimentos ativos no <Link className={smallLink} href={href("catalog")}>Catálogo</Link>.
        </p> : <>
          <form action={path+"#agendar"} className="flex max-w-lg flex-wrap items-end gap-2 [&>label]:flex-[1_1_12rem]">
            <input type="hidden" name="guia" value="appointments"/>
            {Object.entries(params).map(([name,value])=><input key={name} type="hidden" name={name} value={value}/>)}
            {selected && <input type="hidden" name="pacote" value={selected.id}/>}
            <Field label="Dia do atendimento"><input className={field} name="dia" type="date" key={chosenDay} min={range.min} max={range.max} defaultValue={chosenDay} required/></Field>
            <Button variant="outline">Ver horários</Button>
          </form>
          {!selected && !customerChoices.length ? <p className={empty}>Nenhum cliente disponível. <Link href="/contacts" className={smallLink}>Abrir contatos</Link></p> :
          slots.length ? <Operation key={chosenDay+(selected?.id??"")+search} op="book" label="Confirmar agendamento">
            <input type="hidden" name="requestId" value={aestheticsRequestId()}/>
            <input type="hidden" name="packageId" value={selected?.id ?? ""}/>
            <div className="grid gap-3 sm:grid-cols-2">
              {selected ? <>
                <input type="hidden" name="contactId" value={selected.contactId}/>
                <input type="hidden" name="procedureId" value={selected.procedureId}/>
                <input type="hidden" name="kind" value="session"/>
              </> : <>
                {customerField}
                <Field label="Procedimento"><select className={field} name="procedureId" required>
                  <option value="">Selecione</option>{activeProcedures.map(item=><option key={item.id} value={item.id}>{item.name} · {item.duration} min</option>)}
                </select></Field>
                <Field label="Tipo de atendimento"><select className={field} name="kind">
                  <option value="evaluation">Avaliação</option><option value="session">Sessão avulsa</option>
                </select></Field>
              </>}
              <Field label="Profissional"><select className={field} name="professionalId" required>
                <option value="">Selecione</option>{activeProfessionals.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
              </select></Field>
              <Field label="Horário disponível"><select className={field} name="startsAt" required>
                <option value="">Selecione</option>{slots.map(item=><option key={item.startUtc} value={item.startUtc}>{date.format(new Date(item.startUtc))}</option>)}
              </select></Field>
            </div>
            <p className={muted}>O horário bloqueia {settings.slotMinutes} minutos na Agenda compartilhada.</p>
          </Operation> : <div className={empty}>Sem horários livres em {shortDate(chosenDay)}.{" "}
            {chosenDay<range.max && <Link className={smallLink} href={href("appointments",{...params,dia:addDaysISO(chosenDay,1),...(selected?{pacote:selected.id}:{})})+"#agendar"}>Ver dia seguinte</Link>}
          </div>}
        </>}
      </Section>}
      {canEdit && !canBook && <p className={muted}>{agendaEnabled()?"Para agendar, você precisa de permissão para editar a Agenda.":"Para agendar pelo CRM, habilite o módulo Agenda."}</p>}
      <Section title="Histórico de atendimentos" actions={<span className={muted}>{appointments.length===150?"Até 150 registros":appointments.length}</span>}>
        {appointments.length ? <ul className="divide-y">{appointments.map(item=><VisitRow key={item.id} visit={item} date={date} params={params}/>)}</ul> :
          <p className={muted}>Nenhum atendimento encontrado.</p>}
      </Section>
    </>}
  </BusinessWorkspace>;
}
