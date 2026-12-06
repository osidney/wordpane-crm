import Link from "next/link";
import { CalendarClock, ClipboardList, Stethoscope, UserRoundX } from "lucide-react";
import { ActionForm } from "@/components/automation/action-form";
import { PageHeader } from "@/components/ui/page-header";
import {
  ScheduleBlock, ScheduleLabel, ScheduleWorkspace, scheduleInputClass, type ScheduleQuery,
} from "@/components/vertical-scheduling/workspace";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { dayIsoInTz } from "@/lib/time/slots";
import { getSettings } from "@/server/agenda/settings";
import { clinicIndicators, clinicPatients, clinicWaitlist, paymentModes } from "@/server/clinic/service";
import { tasksEnabled } from "@/server/tasks/access";
import { scheduleCatalog, scheduleContacts } from "@/server/vertical-scheduling/service";
import { requireVertical } from "@/server/verticals/access";
import { manageReception } from "./actions";

const path = "/clinicas";
const input = scheduleInputClass;
const link = "inline-flex min-h-9 w-fit items-center rounded-xl border bg-card px-3 py-2 text-sm font-semibold text-brand-text hover:bg-brand-tint";
const muted = "text-sm text-text-2";
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const formatDate = (day: string) => day.split("-").reverse().join("/");

type ClinicQuery = ScheduleQuery & { paciente?: string; pacienteBusca?: string };

function href(tab: "recepcao" | "agenda", contact?: string) {
  const params = new URLSearchParams({ guia: tab });
  if (contact) params.set(tab === "agenda" ? "contato" : "paciente", contact);
  return path + "?" + params;
}

async function Reception({ actor, query, today, timezone }: {
  actor: SessionContext;
  query: ClinicQuery;
  today: string;
  timezone: string;
}) {
  const org = actor.organizationId;
  const editable = canUseModule(actor, "clinic", true);
  const contactAccess = canUseModule(actor, "contacts");
  const selected = query.paciente?.trim().slice(0, 128);
  const search = query.pacienteBusca?.trim().slice(0, 100) ?? "";
  const [patients, chosen, contacts, waitlist, catalog, canRemind] = await Promise.all([
    contactAccess ? clinicPatients(org, search) : [],
    contactAccess && selected ? clinicPatients(org, "", selected) : [],
    contactAccess ? scheduleContacts(org, search) : [],
    contactAccess ? clinicWaitlist(org, timezone) : [],
    editable && contactAccess ? scheduleCatalog(org, "clinic") : { services: [], professionals: [] },
    editable && contactAccess && canUseModule(actor, "tasks", true) && tasksEnabled(org),
  ]);
  if (!contactAccess) return <ScheduleBlock title="Recepção"><p className={muted}>O acesso aos contatos é necessário para usar a recepção.</p></ScheduleBlock>;
  const patient = chosen[0];
  const guardianInList = contacts.some(contact => contact.id === patient?.guardian);
  const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: timezone });
  return <div className="grid items-start gap-4 xl:grid-cols-2">
    <ScheduleBlock title="Ficha do paciente">
      <form action={path} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="guia" value="recepcao"/>
        {patient && <input type="hidden" name="paciente" value={patient.contact}/>}
        <ScheduleLabel title="Buscar contato no CRM"><input className={input} name="pacienteBusca" defaultValue={search} placeholder="Nome do paciente"/></ScheduleLabel>
        <button className={link}>Buscar</button>
      </form>
      <form action={path} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="guia" value="recepcao"/>
        <input type="hidden" name="pacienteBusca" value={search}/>
        <ScheduleLabel title="Paciente"><select className={input} name="paciente" defaultValue={patient?.contact ?? ""} key={patient?.contact} required>
          <option value="">Selecione um contato</option>
          {patient && !contacts.some(contact => contact.id === patient.contact) && <option value={patient.contact}>{patient.name}</option>}
          {contacts.map(contact => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
        </select></ScheduleLabel>
        <button className={link}>Abrir ficha</button>
      </form>
      {patient && <div className="space-y-4 rounded-2xl border bg-muted p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold">{patient.name}</h3>
          <Link href={href("agenda", patient.contact)} className={link}>Consultas do paciente</Link>
        </div>
        {editable ? <ActionForm key={patient.contact} action={manageReception.bind(null, "patient")} label="Salvar ficha">
          <input type="hidden" name="contact" value={patient.contact}/>
          <ScheduleLabel title="Responsável vinculado"><select className={input} name="guardian" defaultValue={patient.guardian ?? ""}>
            <option value="">Sem responsável</option>
            {patient.guardian && !guardianInList && <option value={patient.guardian}>{patient.guardianName}</option>}
            {contacts.filter(contact => contact.id !== patient.contact).map(contact => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
          </select></ScheduleLabel>
          <div className="grid gap-3 sm:grid-cols-2">
            <ScheduleLabel title="Modalidade de pagamento"><select className={input} name="payment" defaultValue={patient.payment}>
              {Object.entries(paymentModes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select></ScheduleLabel>
            <ScheduleLabel title="Unidade de preferência"><input className={input} name="unit" maxLength={120} defaultValue={patient.unit}/></ScheduleLabel>
          </div>
          <ScheduleLabel title="Data prevista para retorno"><input className={input} name="returnOn" type="date" defaultValue={patient.returnOn ?? ""}/></ScheduleLabel>
        </ActionForm> : <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div><dt className={muted}>Responsável</dt><dd>{patient.guardianName || "Sem responsável"}</dd></div>
          <div><dt className={muted}>Pagamento</dt><dd>{paymentModes[patient.payment]}</dd></div>
          <div><dt className={muted}>Unidade</dt><dd>{patient.unit || "A definir"}</dd></div>
          <div><dt className={muted}>Retorno</dt><dd>{patient.returnOn ? formatDate(patient.returnOn) : "A definir"}</dd></div>
        </dl>}
        {canRemind && patient.returnOn && patient.returnOn >= today && <div className="space-y-2 border-t pt-3">
          <p className={muted}>A tarefa de retorno fica na sua lista, às 9h, com 15 minutos de antecedência.</p>
          <ActionForm key={patient.contact + patient.returnOn} action={manageReception.bind(null, "return")} label="Criar tarefa de retorno" secondary>
            <input type="hidden" name="contact" value={patient.contact}/>
          </ActionForm>
        </div>}
      </div>}
      {patients.length > 0 && <ul className="divide-y" aria-label="Pacientes cadastrados">{patients.map(item => <li key={item.contact}>
        <Link className="flex items-center justify-between gap-4 py-3 text-sm hover:text-brand-text" href={href("recepcao", item.contact)}>
          <span className="font-semibold">{item.name}</span>
          <span className={muted}>{item.returnOn ? "Retorno em " + formatDate(item.returnOn) : paymentModes[item.payment]}</span>
        </Link>
      </li>)}</ul>}
    </ScheduleBlock>
    <ScheduleBlock title="Lista de espera">
      {editable && <details className="rounded-xl border bg-muted p-3" open={Boolean(patient)}>
        <summary className="cursor-pointer font-semibold">Adicionar à lista</summary>
        <div className="mt-3">
          <ActionForm key={patient?.contact} action={manageReception.bind(null, "wait")} label="Registrar pedido de encaixe">
            <ScheduleLabel title="Paciente"><select className={input} name="contact" defaultValue={patient?.contact ?? ""} required>
              <option value="">Selecione um contato</option>
              {patient && !contacts.some(contact => contact.id === patient.contact) && <option value={patient.contact}>{patient.name}</option>}
              {contacts.map(contact => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
            </select></ScheduleLabel>
            <ScheduleLabel title="Tipo de consulta"><select className={input} name="service" required>
              <option value="">Selecione o tipo de consulta</option>
              {catalog.services.filter(service => service.active).map(service => <option key={service.id} value={service.id}>{service.name}</option>)}
            </select></ScheduleLabel>
            <ScheduleLabel title="Profissional de preferência"><select className={input} name="professional">
              <option value="">Qualquer profissional</option>
              {catalog.professionals.filter(professional => professional.active).map(professional => <option key={professional.id} value={professional.id}>
                {professional.name}{professional.location && " · " + professional.location}
              </option>)}
            </select></ScheduleLabel>
            <div className="grid gap-3 sm:grid-cols-2">
              <ScheduleLabel title="Disponível a partir de"><input type="date" name="fromOn" min={today} defaultValue={today} className={input} required/></ScheduleLabel>
              <ScheduleLabel title="Disponível até (opcional)"><input type="date" name="throughOn" min={today} className={input}/></ScheduleLabel>
            </div>
          </ActionForm>
        </div>
      </details>}
      {waitlist.length ? <ol className="space-y-3">{waitlist.map(entry => <li key={entry.id} className="space-y-3 rounded-xl border p-3">
        <div className="space-y-1">
          <Link className="font-semibold hover:underline" href={href("recepcao", entry.contact)}>{entry.name}</Link>
          <p className={muted}>{entry.serviceName} · {entry.professionalName ?? "Qualquer profissional"}</p>
          <p className={muted}>{formatDate(entry.fromOn)}{entry.throughOn ? " até " + formatDate(entry.throughOn) : " em diante"}</p>
          {entry.throughOn && entry.throughOn < today && <span className="text-xs font-semibold text-danger-text">Período encerrado</span>}
        </div>
        {editable && <>
          {entry.matches.length > 0 ? <ActionForm action={manageReception.bind(null, "place")} label="Vincular encaixe">
            <input name="id" type="hidden" value={entry.id}/>
            <ScheduleLabel title="Consulta agendada"><select className={input} name="appointment" required>
              <option value="">Selecione a consulta</option>
              {entry.matches.map(match => <option value={match.id} key={match.id}>{dateTime.format(new Date(match.starts))} · {match.professional}</option>)}
            </select></ScheduleLabel>
          </ActionForm> : <Link className={link} href={href("agenda", entry.contact)}>Agendar consulta</Link>}
          <ActionForm action={manageReception.bind(null, "close")} label="Remover da fila" secondary>
            <input name="id" type="hidden" value={entry.id}/>
          </ActionForm>
        </>}
      </li>)}</ol> : <p className={muted}>Nenhum paciente aguardando encaixe.</p>}
    </ScheduleBlock>
  </div>;
}

export default async function ClinicsPage({ searchParams }: { searchParams: Promise<ClinicQuery> }) {
  const actor = await requireVertical("clinic");
  const query = await searchParams;
  const { timezone } = await getSettings(actor.organizationId);
  const today = dayIsoInTz(new Date(), timezone);
  const indicators = await clinicIndicators(actor.organizationId, today, timezone);
  const metrics = [
    { label: "Ocupação da agenda · 7 dias", value: indicators.capacity ? percent.format(indicators.occupied / indicators.capacity) : "—", icon: CalendarClock },
    { label: "Faltas · últimos 30 dias", value: indicators.missed, icon: UserRoundX },
    { label: "Taxa de faltas · últimos 30 dias", value: indicators.visits ? percent.format(indicators.missed / indicators.visits) : "—", icon: ClipboardList },
  ];
  return <ScheduleWorkspace actor={actor} module="clinic" query={query}
    header={<>
      <PageHeader businessModule icon={Stethoscope} title="Clínicas" description="Organize consultas, retornos e encaixes da recepção."/>
      <div className="grid gap-3 sm:grid-cols-3">{metrics.map(({ label, value, icon: Icon }) => <div key={label} className="flex items-center gap-3 rounded-2xl border bg-card p-4">
        <span className="rounded-xl bg-brand-tint p-3 text-brand-text"><Icon size={18} aria-hidden/></span>
        <div><strong className="text-xl">{value}</strong><p className={muted}>{label}</p></div>
      </div>)}</div>
    </>}
    extraTab={{ id: "recepcao", label: "Recepção" }}
    onAppointment={item => canUseModule(actor,"contacts") && <Link className={link} href={href("recepcao", item.contactId)}>Ficha e retorno do paciente</Link>}
    extra={query.guia === "recepcao" ? <Reception actor={actor} query={query} today={today} timezone={timezone}/> : null}
  />;
}
