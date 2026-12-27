import Link from "next/link";
import { ArrowUpRight, Scissors } from "lucide-react";
import { empty, linkClass as button, textLink } from "@/components/vertical-scheduling/fields";
import { ReturnFilter, ReturnStatus } from "@/components/vertical-scheduling/returns";
import { VisitRow } from "@/components/vertical-scheduling/visit-row";
import { safeText } from "@/components/vertical-scheduling/filters";
import { ActionForm } from "@/components/automation/action-form";
import { PageHeader } from "@/components/ui/page-header";
import { ScheduleBlock, ScheduleLabel, ScheduleWorkspace, scheduleInputClass, type ScheduleQuery } from "@/components/vertical-scheduling/workspace";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { dayIsoInTz } from "@/lib/time/slots";
import { getSettings } from "@/server/agenda/settings";
import { barberCycle, barberMonthlyCommissions, barberProfile, barberReturns } from "@/server/barber/service";
import { tasksEnabled } from "@/server/tasks/access";
import { appointmentLabels, scheduleAppointments, scheduleCatalog, scheduleContacts } from "@/server/vertical-scheduling/service";
import { requireVertical } from "@/server/verticals/access";
import { manageBarber } from "./actions";

type BarberQuery = ScheduleQuery & { mes?: string };
const input = scheduleInputClass;
const tab = "acompanhamento";
const path = "/barbearias";
const formatMoney = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const money = (cents: number) => formatMoney.format(cents / 100);
const date = (iso: string) => iso.split("-").reverse().join("/");
const profileHref = (id: string) => path + "?" + new URLSearchParams({ guia: tab, contato: id });

async function BarberDetails({ actor, query }: { actor: SessionContext; query: BarberQuery }) {
  const org = actor.organizationId;
  const edit = canUseModule(actor, "barber", true);
  const contactsAllowed = canUseModule(actor, "contacts");
  const financeAllowed = canUseModule(actor, "finance");
  const tasks = contactsAllowed && canUseModule(actor,"tasks") && await tasksEnabled(org);
  const taskViewer = tasks ? actor.userId : undefined;
  const search = safeText(query.busca);
  const selectedId = safeText(query.contato,160);
  const { timezone } = await getSettings(org);
  const today = dayIsoInTz(new Date(), timezone);
  const monthInput = barberCycle.safeParse(query.mes);
  const month = monthInput.success ? monthInput.data : today.slice(0, 7);
  const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: timezone });
  const onlyDue = query.retornos==="pendentes";
  const listing = (contact?:string, pending=onlyDue, term=search) => path+"?"+new URLSearchParams({
    guia:tab,...(term?{busca:term}:{}),...(pending?{retornos:"pendentes"}:{}),...(contact?{contato:contact}:{}),
    ...(financeAllowed && monthInput.success?{mes:month}:{}),
  });
  const contextFields = <>
    {onlyDue && <input name="retornos" type="hidden" value="pendentes"/>}
    {financeAllowed && monthInput.success && <input name="mes" type="hidden" value={month}/>}
  </>;
  const [contacts, selected, returns, commissions] = await Promise.all([
    contactsAllowed ? scheduleContacts(org, search) : [],
    contactsAllowed && selectedId ? scheduleContacts(org, "", selectedId) : [],
    contactsAllowed ? barberReturns(org, timezone, search, undefined, taskViewer, onlyDue?today:undefined) : [],
    financeAllowed ? barberMonthlyCommissions(org, month, timezone) : [],
  ]);
  const taskAccess = tasks && edit && canUseModule(actor,"tasks",true);
  const selectedContact = selected[0];
  const profile = selectedContact ? await barberProfile(org, selectedContact.id) : null;
  const [history, catalog] = await Promise.all([
    selectedContact ? scheduleAppointments(org, "barber", { contact: selectedContact.id }) : [],
    profile ? scheduleCatalog(org, "barber") : null,
  ]);
  const total = commissions.reduce((sum, item) => sum + item.commission, 0);
  const selectedReturn = returns.find(row => row.contact === selectedContact?.id)
    ?? (selectedContact ? (await barberReturns(org, timezone, "", selectedContact.id, taskViewer))[0] : undefined);
  const editProfile = edit && canUseModule(actor, "contacts", true);
  const editCommission = edit && canUseModule(actor, "finance", true);

  return <div className="space-y-4">
    {contactsAllowed && <div className="grid items-start gap-4 xl:grid-cols-2">
      <ScheduleBlock title="Acompanhar clientes">
        <form action={path} className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
          <input type="hidden" name="guia" value={tab} />
          {contextFields}
          <ScheduleLabel title="Buscar contato"><input name="busca" key={search} type="search" maxLength={100} className={input} defaultValue={search} placeholder="Nome do cliente" /></ScheduleLabel>
          <button className={button}>Buscar</button>
        </form>
        <form action={path} className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
          <input type="hidden" name="guia" value={tab} />
          {contextFields}
          <input type="hidden" name="busca" value={search} />
          <ScheduleLabel title="Cliente"><select key={selectedContact?.id ?? "empty"} name="contato" className={input} required defaultValue={selectedContact?.id ?? ""}>
            <option value="">Selecione um contato</option>
            {selectedContact && !contacts.some(item => item.id === selectedContact.id) && <option value={selectedContact.id}>{selectedContact.name}</option>}
            {contacts.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></ScheduleLabel>
          <button className={button}>Abrir ficha</button>
        </form>
        {search && <Link href={listing(undefined,onlyDue,"")} className={textLink}>Limpar busca</Link>}
        {!contacts.length && <p className={empty}>Nenhum contato encontrado. <Link className={textLink} href="/contacts">Abrir contatos</Link></p>}
        <div className="space-y-2">
          <ReturnFilter active={onlyDue} href={listing(selectedContact?.id,!onlyDue)}/>
          {returns.length ? <ul className="divide-y">{returns.map(row => <li className="flex flex-wrap items-center justify-between gap-3 py-2.5" key={row.contact}>
            <div className="min-w-0">
              <Link className="font-semibold text-brand-text hover:underline" href={listing(row.contact)+"#ficha"}>{row.customer}</Link>
              <p className="text-sm text-text-2">Último atendimento em {date(row.last)}</p>
            </div>
            <ReturnStatus due={row.due} pending={row.pending} today={today}/>
          </li>)}</ul> : <p className="text-sm text-text-2">{onlyDue?"Nenhum retorno pendente para este filtro.":"Nenhum cliente com atendimento concluído nesta lista."}</p>}
          {returns.length===150 && <p className="text-sm text-text-2">Exibindo os primeiros 150 retornos. Busque pelo nome para localizar outro cliente.</p>}
        </div>
      </ScheduleBlock>
      {!selectedContact && <ScheduleBlock title="Ficha do cliente"><p className={empty}>
        {selectedId?"Contato indisponível. Selecione outro cliente.":"Escolha um cliente para consultar as preferências, os pacotes e o histórico de atendimentos."}
      </p></ScheduleBlock>}
      {selectedContact && profile && <ScheduleBlock id="ficha" key={selectedContact.id} title={selectedContact.name} actions={
        <Link className={textLink} href={listing()+"#retornos"}>Fechar ficha</Link>}>
        <div className="flex flex-wrap items-center gap-2">
          <Link className={button} href={"/contacts?contato=" + encodeURIComponent(selectedContact.id)}>Abrir contato <ArrowUpRight size={14} /></Link>
          <Link className={button} href={path + "?contato=" + encodeURIComponent(selectedContact.id)}>Ver agenda do cliente</Link>
          <Link className={textLink} href={path+"?guia=pacotes&contato="+encodeURIComponent(selectedContact.id)}>Ver pacotes</Link>
          {edit && !selectedReturn?.pending && <Link className={textLink} href={path+"?"+new URLSearchParams({guia:"agenda",contato:selectedContact.id,
            profissional:profile.preferred??"",dia:selectedReturn && selectedReturn.due>=today?selectedReturn.due:today})+"#agendar"}>Agendar retorno</Link>}
        </div>
        {editProfile ? <ActionForm action={manageBarber.bind(null, "profile")} label="Salvar preferências">
          <input type="hidden" name="contact" value={selectedContact.id} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <ScheduleLabel title="Barbeiro preferido"><select className={input} name="preferred" defaultValue={profile.preferred ?? ""}>
              <option value="">Sem preferência</option>
              {catalog?.professionals.filter(item => item.active || item.id === profile.preferred).map(item => <option key={item.id} value={item.id}>
                {item.name}{item.active ? "" : " (inativo)"}
              </option>)}
            </select></ScheduleLabel>
            <ScheduleLabel title="Frequência habitual em dias"><input name="cadence" className={input} type="number" min={1} max={365} defaultValue={profile.cadence} required /></ScheduleLabel>
          </div>
          <ScheduleLabel title="Preferências de corte e atendimento">
            <textarea className={input} name="preferences" rows={3} maxLength={2000} defaultValue={profile.preferences} />
          </ScheduleLabel>
        </ActionForm> : <dl className="space-y-2 text-sm text-text-2">
          <div><dt className="font-semibold">Barbeiro preferido</dt><dd>{catalog?.professionals.find(item => item.id === profile.preferred)?.name ?? "Sem preferência"}</dd></div>
          <div><dt className="font-semibold">Frequência habitual</dt><dd>{profile.cadence} dias</dd></div>
          <div><dt className="font-semibold">Preferências de corte e atendimento</dt><dd className="whitespace-pre-wrap break-words">{profile.preferences || "Sem preferências registradas"}</dd></div>
        </dl>}
        {selectedReturn && <div className="space-y-2 rounded-xl border bg-brand-tint p-3">
          <p className="text-sm font-semibold">Retorno previsto para {date(selectedReturn.due)}</p>
          {selectedReturn.task ? <Link className={button} href={"/tarefas/" + selectedReturn.task}>Abrir tarefa de retorno</Link>
            : tasks && selectedReturn.hasTask ? <p className="text-sm">Já existe uma tarefa de retorno.</p>
            : selectedReturn.pending ? <p className="text-sm">Já existe um horário marcado.</p>
            : taskAccess && <ActionForm action={manageBarber.bind(null, "followup")} label="Criar tarefa de retorno" secondary>
              <input type="hidden" name="contact" value={selectedContact.id} />
            </ActionForm>}
        </div>}
        <div className="border-t pt-3">
          <h3 className="font-semibold">Histórico de atendimentos</h3>
          {history.length ? <ul className="divide-y">{history.map(item => <VisitRow key={item.id}
            href={path+"?"+new URLSearchParams({contato:selectedContact.id,atendimento:item.id})+"#atendimento"}
            customer={item.service} details={item.professional} date={dateTime} starts={item.starts}
            state={item.status} label={appointmentLabels[item.status]}/>
          )}</ul> : <p className="mt-1 text-sm text-text-2">Nenhum atendimento registrado para este cliente.</p>}
        </div>
      </ScheduleBlock>}
    </div>}
    {financeAllowed && <ScheduleBlock title="Comissões por barbeiro">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form action={path} className="flex flex-wrap items-end gap-2">
          {selectedContact && <input type="hidden" name="contato" value={selectedContact.id}/>}
          {search && <input type="hidden" name="busca" value={search}/>}
          <input type="hidden" name="guia" value={tab} />
          {onlyDue && <input name="retornos" type="hidden" value="pendentes"/>}
          <ScheduleLabel title="Mês dos atendimentos"><input name="mes" className={input} type="month" defaultValue={month} required /></ScheduleLabel>
          <button className={button}>Consultar</button>
        </form>
        <div className="rounded-xl border bg-brand-tint px-4 py-2">
          <p className="text-xs text-text-2">Total em comissões</p>
          <p className="text-xl font-bold">{money(total)}</p>
        </div>
      </div>
      <p className="text-sm text-text-2">A comissão é registrada quando o atendimento é concluído, com base no valor do serviço. Atendimentos de pacote registrados com valor zero não geram comissão.</p>
      {commissions.length ? <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {commissions.map(item => <li key={item.professional} className="min-w-0 space-y-3 rounded-xl border p-3">
          <p className="font-semibold">{item.name}{!item.active && <span className="ml-1 text-sm font-normal text-text-2">(inativo)</span>}</p>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <div><dt className="text-text-2">Concluídos</dt><dd>{item.completed}</dd></div>
            <div><dt className="text-text-2">Valor dos serviços</dt><dd>{money(item.revenue)}</dd></div>
            <div><dt className="text-text-2">Comissão do mês</dt><dd className="font-bold">{money(item.commission)}</dd></div>
            <div><dt className="text-text-2">Percentual atual</dt><dd>{(item.basis / 100).toLocaleString("pt-BR")}%</dd></div>
          </dl>
          {editCommission && <ActionForm action={manageBarber.bind(null, "commission")} label="Salvar percentual" secondary>
            <input type="hidden" name="professional" value={item.professional} />
            <ScheduleLabel title="Percentual de comissão"><input className={input} name="percent" type="number" step="0.01" min={0} max={100} defaultValue={item.basis / 100} required /></ScheduleLabel>
          </ActionForm>}
        </li>)}
      </ul> : <p className="text-sm text-text-2">Cadastre profissionais para acompanhar as comissões.</p>}
    </ScheduleBlock>}
  </div>;
}

export default async function BarbeariasPage({ searchParams }: { searchParams: Promise<BarberQuery> }) {
  const [actor, query] = await Promise.all([requireVertical("barber"), searchParams]);
  const contactsAllowed = canUseModule(actor, "contacts");
  const detailsAllowed = contactsAllowed || canUseModule(actor, "finance");
  return <ScheduleWorkspace actor={actor} module="barber" query={query}
    header={<PageHeader businessModule title="Barbearias" icon={Scissors} description="Organize a agenda da equipe, acompanhe clientes e consulte os resultados dos atendimentos." />}
    extraTab={detailsAllowed ? { id: tab, label: contactsAllowed && canUseModule(actor, "finance") ? "Clientes e comissões" : contactsAllowed ? "Clientes" : "Comissões" } : undefined}
    onAppointment={contactsAllowed ? item => <Link className={button} href={profileHref(item.contactId)}>Abrir ficha da barbearia <ArrowUpRight size={14} /></Link> : undefined}
    extra={detailsAllowed && query.guia === tab && <BarberDetails actor={actor} query={query} />}
  />;
}
