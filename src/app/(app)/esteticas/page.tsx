import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowUpRight, CalendarDays, ChevronRight, ClipboardList, HeartHandshake, Sparkles, Wallet } from "lucide-react";
import { z } from "zod";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { addDaysISO, dayIsoInTz } from "@/lib/time/slots";
import { PageHeader } from "@/components/ui/page-header";
import { agendaEnabled } from "@/server/agenda/flag";
import { computeAvailability } from "@/server/agenda/availability";
import { getSettings } from "@/server/agenda/settings";
import { asaasEnabled } from "@/server/asaas/access";
import { tasksEnabled } from "@/server/tasks/access";
import {
  aestheticsAppointments, aestheticsCatalog, aestheticsEnabled, aestheticsPackages, aestheticsRequestId,
  aestheticsSummary, appointmentStatuses, packageStatuses,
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
    <input type="hidden" name="requestId" value={aestheticsRequestId()}/>
    <Field label="Data do retorno"><input className={field} name="dueOn" type="date" defaultValue={addDaysISO(today,1)} required/></Field>
  </Operation>;
}

function PackRow({ pack }: { pack:Package }) {
  return <li><Link href={href("packages",{ pacote:pack.id })} className="flex flex-wrap items-center justify-between gap-3 rounded-lg py-3 hover:bg-muted">
    <div className="min-w-0"><strong className="break-words">{pack.customer}</strong>
      <p className={muted}>{pack.name} · {pack.used}/{pack.total} usadas · validade {shortDate(pack.expiresOn)}</p></div>
    <span className="inline-flex items-center gap-2"><Status tone={pack.status==="active"?"good":pack.status==="expired"?"attention":"neutral"}>{packageStatuses[pack.status]}</Status><ChevronRight size={16} aria-hidden /></span>
  </Link></li>;
}

function VisitRow({ visit, date }: { visit:Appointment;date:Intl.DateTimeFormat }) {
  return <li><Link href={href("appointments",{ atendimento:visit.id })} className="flex flex-wrap items-center justify-between gap-3 rounded-lg py-3 hover:bg-muted">
    <div className="min-w-0"><strong className="break-words">{visit.customer}</strong>
      <p className={muted}>{visit.kind==="evaluation"?"Avaliação · ":""}{visit.procedure} · {visit.professional} · {date.format(new Date(visit.startsAt))}</p></div>
    <span className="inline-flex items-center gap-2"><Status tone={visit.status==="realizada"?"good":visit.status==="no_show"?"attention":"neutral"}>{appointmentStatuses[visit.status]}</Status><ChevronRight size={16} aria-hidden /></span>
  </Link></li>;
}

export default async function Esteticas({ searchParams }: {
  searchParams:Promise<{ guia?:string;q?:string;dia?:string;pacote?:string;atendimento?:string }>;
}) {
  const session = await getSessionOrNull();
  if (!session || !canUseModule(session,"aesthetics") || needsConversationFilter(session) ||
    !await aestheticsEnabled(session.organizationId)) notFound();
  const org = session.organizationId, query = await searchParams, sql = getSql();
  const tab = Object.hasOwn(pages,query.guia ?? "") ? query.guia as PageTab : "overview";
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
  const chosenDay = z.iso.date().safeParse(query.dia).success && query.dia! >= today && query.dia!<=last ? query.dia! : today;
  const search = query.q?.trim().slice(0,100) ?? "";
  const packId = z.uuid().safeParse(query.pacote).success ? query.pacote : undefined;
  const visitId = z.uuid().safeParse(query.atendimento).success ? query.atendimento : undefined;
  const [catalog, list, appointments, summary, customerChoices, leadChoices, selected, visit, slots] = await Promise.all([
    aestheticsCatalog(org),
    tab === "appointments" || tab === "catalog" ? [] : aestheticsPackages(org,today,{search}),
    tab === "packages" || tab === "catalog" ? [] : aestheticsAppointments(org,{search}),
    tab === "overview" ? aestheticsSummary(org,today) : null,
    canEdit && contacts && (tab==="appointments"||tab==="packages") ? sql<{id:string;name:string}[]>`
      select c.id,c.name from contact c where c.organization_id=${org} and c.archived_at is null
        and strpos(lower(c.name),lower(${search}))>0
        and not exists(select 1 from conversation b where b.organization_id=c.organization_id and b.contact_id=c.id and b.is_test)
      order by c.name,c.id limit 100` : [],
    canEdit && pipeline && contacts && tab==="packages" ? sql<{id:string;name:string;stage:string}[]>`
      select l.id,c.name,s.name as stage from lead l join contact c on c.organization_id=l.organization_id and c.id=l.contact_id
      join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
      where l.organization_id=${org} and l.removed_from_funnel_at is null and c.archived_at is null
        and strpos(lower(c.name),lower(${search}))>0 order by c.name,l.id limit 100` : [],
    packId && (tab==="packages"||tab==="appointments") ? aestheticsPackages(org,today,{id:packId}).then(r=>r[0]??null) : null,
    visitId && tab==="appointments" ? aestheticsAppointments(org,{id:visitId}).then(r=>r[0]??null) : null,
    canBook && contacts && tab==="appointments" ? computeAvailability(org,{ fromISO:chosenDay,toISO:chosenDay,settings }) : [],
  ]);

  const date = new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:timezone});
  const activeProcedures = catalog.procedures.filter(item=>item.active);
  const activeProfessionals = catalog.professionals.filter(item=>item.active);
  const activeOffers = catalog.offers.filter(item=>item.active && item.procedureActive);
  const customerField = <Field label="Cliente"><select className={field} name="contactId" required>
    <option value="">Selecione um contato</option>{customerChoices.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
  </select></Field>;

  return <main className="mx-auto max-w-7xl space-y-5 p-4 md:p-7">
    <PageHeader businessModule icon={Sparkles} title="Estéticas" description="Acompanhe avaliações, procedimentos e sessões dos seus clientes." />
    <nav aria-label="Seções de Estéticas" className="flex flex-wrap gap-2 border-b pb-3">
      {(Object.entries(pages) as [PageTab,string][]).map(([id,label])=><Link key={id} href={href(id)}
        aria-current={id===tab?"page":undefined}
        className={"rounded-lg border px-3 py-2 text-sm font-semibold "+(id===tab?"border-brand-soft bg-brand-tint text-brand-text":"border-transparent hover:border-border")}>{label}</Link>)}
    </nav>

    {tab==="overview" && summary && <>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[{label:"Pacotes ativos",value:summary.active,icon:Wallet},{label:"Pacotes com 1 sessão restante",value:summary.low,icon:ClipboardList},
          {label:"Atendimentos futuros",value:summary.future,icon:CalendarDays},{label:"Avaliações sem pacote",value:summary.evaluation,icon:HeartHandshake}].map(({label,value,icon:Icon})=>
          <div key={label} className="flex items-center gap-3 rounded-2xl border bg-card p-4">
            <span className="rounded-xl bg-brand-tint p-3 text-brand-text"><Icon size={19} aria-hidden/></span>
            <div><strong className="text-2xl tabular-nums">{value}</strong><p className={muted}>{label}</p></div>
          </div>)}
      </div>
      <div className={grid}>
        <Section title="Próximos atendimentos">
          {appointments.some(item=>item.status==="agendada"&&new Date(item.startsAt)>=new Date()) ?
            <ul className="divide-y">{appointments.filter(item=>item.status==="agendada"&&new Date(item.startsAt)>=new Date())
              .slice(0,6).map(item=><VisitRow key={item.id} visit={item} date={date}/>)}</ul> :
            <p className={muted}>Nenhum atendimento futuro na agenda.</p>}
          <Link href={href("appointments")} className={smallLink}>Ver atendimentos <ArrowUpRight size={15} aria-hidden/></Link>
        </Section>
        <Section title="Pacotes para acompanhar">
          {list.some(item=>item.status==="active"&&item.total-item.used<=1) ?
            <ul className="divide-y">{list.filter(item=>item.status==="active"&&item.total-item.used<=1).slice(0,6)
              .map(item=><PackRow key={item.id} pack={item}/>)}</ul> :
            <p className={muted}>Nenhum pacote ativo com saldo próximo do fim.</p>}
          <Link href={href("packages")} className={smallLink}>Ver pacotes <ArrowUpRight size={15} aria-hidden/></Link>
        </Section>
      </div>
    </>}

    {tab==="catalog" && <AestheticsCatalog catalog={catalog} edit={canEdit}/>}

    {(tab==="appointments"||tab==="packages") && <form action={path} className="flex max-w-lg items-end gap-2">
      <input type="hidden" name="guia" value={tab}/>
      {packId && <input type="hidden" name="pacote" value={packId}/>}
      {chosenDay!==today && <input type="hidden" name="dia" value={chosenDay}/>}
      <Field label="Buscar cliente"><input className={field} name="q" defaultValue={search} placeholder="Nome do contato"/></Field>
      <button className="min-h-10 rounded-xl border px-3 text-sm font-semibold">Buscar</button>
    </form>}

    {tab==="packages" && <>
      {selected && <Section title={selected.customer}>
        <div className="flex flex-wrap items-center gap-2">
          <strong>{selected.name}</strong><Status tone={selected.status==="active"?"good":"neutral"}>{packageStatuses[selected.status]}</Status>
        </div>
        <p className={muted}>{selected.procedure} · {money.format(selected.price/100)} · {shortDate(selected.startsOn)} a {shortDate(selected.expiresOn)}</p>
        <p className="text-sm">{selected.used} usadas · {selected.reserved} reservadas · <strong>{selected.balance} livres</strong> de {selected.total} sessões</p>
        <div className="flex flex-wrap items-center gap-4">
          {contacts && <Link href={"/contacts?contato="+encodeURIComponent(selected.contactId)} className={smallLink}>Abrir ficha</Link>}
          {pipeline && selected.leadId && <Link href={"/pipeline?lead="+encodeURIComponent(selected.leadId)} className={smallLink}>Abrir negociação</Link>}
          {finance && selected.leadId && <Link href={"/pipeline/"+encodeURIComponent(selected.leadId)+"/cobrancas"} className={smallLink}>Ver cobranças</Link>}
          {canBook && contacts && selected.status!=="expired" && selected.status!=="cancelled" && selected.balance>0 &&
            <Link href={href("appointments",{pacote:selected.id})} className={smallLink}>Agendar sessão do pacote</Link>}
        </div>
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
      {canEdit && contacts && <details open={!list.length} className={panel}>
        <summary className="cursor-pointer font-semibold">Registrar pacote</summary>
        {!activeOffers.length ? <p className={muted}>Cadastre um modelo no <Link className={smallLink} href={href("catalog")}>Catálogo</Link>.</p> :
          <Operation op="purchase" label="Registrar contratação">
            <input type="hidden" name="requestId" value={aestheticsRequestId()}/>
            <div className="grid gap-3 sm:grid-cols-2">{customerField}
              <Field label="Modelo de pacote"><select name="offerId" className={field} required>
                <option value="">Selecione</option>{activeOffers.map(item=><option key={item.id} value={item.id}>{item.name} · {item.sessions} sessões · {money.format(item.price/100)}</option>)}
              </select></Field>
              <Field label="Início da validade"><input className={field} name="startsOn" type="date" defaultValue={today} required/></Field>
              {pipeline ? <Field label="Negociação do mesmo contato"><select className={field} name="leadId">
                <option value="">Sem negociação</option>{leadChoices.map(item=><option key={item.id} value={item.id}>{item.name} · {item.stage}</option>)}
              </select></Field> : <input type="hidden" name="leadId" value=""/>}
            </div>
          </Operation>}
      </details>}
      <Section title="Pacotes de clientes">
        {list.length ? <ul className="divide-y">{list.map(item=><PackRow key={item.id} pack={item}/>)}</ul> :
          <p className={muted}>Nenhum pacote encontrado.</p>}
      </Section>
    </>}

    {tab==="appointments" && <>
      {visit && <Section title={visit.customer}>
        <div className="flex flex-wrap items-center gap-2"><strong>{visit.procedure}</strong>
          <Status tone={visit.status==="realizada"?"good":visit.status==="no_show"?"attention":"neutral"}>{appointmentStatuses[visit.status]}</Status></div>
        <p className={muted}>{visit.professional} · {date.format(new Date(visit.startsAt))}</p>
        <div className="flex flex-wrap gap-4">
          {agenda && <Link href="/agenda" className={smallLink}>Abrir Agenda</Link>}
          {contacts && <Link href={"/contacts?contato="+encodeURIComponent(visit.contactId)} className={smallLink}>Abrir ficha</Link>}
          {visit.packageId && <Link href={href("packages",{pacote:visit.packageId})} className={smallLink}>Abrir pacote</Link>}
        </div>
        {canBook && visit.status==="agendada" && <div className="flex flex-wrap gap-2">
          {new Date(visit.startsAt)<=new Date() && <>
            <Operation op="attendance" id={visit.id} label="Concluir atendimento"><input type="hidden" name="status" value="realizada"/></Operation>
            <Operation op="attendance" id={visit.id} label="Registrar falta"><input type="hidden" name="status" value="no_show"/></Operation>
          </>}
          <Operation op="attendance" id={visit.id} label="Cancelar atendimento"><input type="hidden" name="status" value="cancelada"/></Operation>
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
      {canBook && contacts && <Section title={selected ? "Agendar sessão do pacote" : "Novo agendamento"}>
        {selected && <p className={muted}>{selected.customer} · {selected.name} · {selected.balance} sessões livres</p>}
        {!activeProcedures.length || !activeProfessionals.length ? <p className={muted}>
          Cadastre profissionais e procedimentos ativos no <Link className={smallLink} href={href("catalog")}>Catálogo</Link>.
        </p> : <>
          <form action={path} className="flex max-w-lg items-end gap-2">
            <input type="hidden" name="guia" value="appointments"/>
            {search && <input type="hidden" name="q" value={search}/>}
            {selected && <input type="hidden" name="pacote" value={selected.id}/>}
            <Field label="Dia do atendimento"><input className={field} name="dia" type="date" min={today} max={last} defaultValue={chosenDay} required/></Field>
            <button className="min-h-10 rounded-xl border px-3 text-sm font-semibold">Ver horários</button>
          </form>
          {slots.length ? <Operation op="book" label="Confirmar agendamento">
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
          </Operation> : <p className={muted}>Não há horários livres para este dia.</p>}
        </>}
      </Section>}
      {!agenda && <p className={muted}>Para agendar pelo CRM, habilite o módulo Agenda.</p>}
      <Section title="Histórico de atendimentos">
        {appointments.length ? <ul className="divide-y">{appointments.map(item=><VisitRow key={item.id} visit={item} date={date}/>)}</ul> :
          <p className={muted}>Nenhum atendimento encontrado.</p>}
      </Section>
    </>}
  </main>;
}
