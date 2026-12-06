import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, ChevronRight, Clock3, PackageCheck, PawPrint, Scissors } from "lucide-react";
import { z } from "zod";
import type { ReactNode } from "react";
import { ActionForm } from "@/components/automation/action-form";
import { PageHeader } from "@/components/ui/page-header";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { getSessionOrNull } from "@/lib/auth/session";
import { dayIsoInTz, timeInTz } from "@/lib/time/slots";
import { getSettings } from "@/server/agenda/settings";
import { asaasEnabled } from "@/server/asaas/access";
import { allowedPetTransitions, categories, petStatuses, type PetCategory } from "@/server/petshop/model";
import { petshopEnabled, petshopWorkspace } from "@/server/petshop/service";
import { tasksEnabled } from "@/server/tasks/access";
import { savePetshop } from "./actions";

const path = "/petshops";
const tabs = { inicio: "Visão geral", reservas: "Reservas e atendimento", pets: "Pets e tutores", servicos: "Serviços", pacotes: "Pacotes" } as const;
type Tab = keyof typeof tabs;
const field = "min-h-10 w-full min-w-0 rounded-lg border bg-background px-3 py-2 text-sm";
const panel = "min-w-0 space-y-4 rounded-2xl border bg-card p-4 sm:p-5";
const formGrid = "grid gap-3 sm:grid-cols-2";
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brDate = (iso: string | null) => iso?.split("-").reverse().join("/");
function section(tab: Tab, params: Record<string, string> = {}) {
  return path + "?" + new URLSearchParams({ guia: tab, ...params });
}
function Label({ title, children }: { title: string; children: ReactNode }) {
  return <label className="grid min-w-0 gap-1 text-sm font-medium">{title}{children}</label>;
}
function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <section className={panel}><h2 className="text-lg font-bold">{title}</h2>{children}</section>;
}
function Operation({ op, id, label, children, secondary }: { op: string; id?: string; label: string; children?: ReactNode; secondary?: boolean }) {
  return <ActionForm action={savePetshop} label={label} secondary={secondary ?? !!id}>
    <input type="hidden" name="op" value={op} />
    {id && <input type="hidden" name="id" value={id} />}
    {children}
  </ActionForm>;
}
function PetFields({ pet }: { pet?: { name: string; species: string; breed: string; size: string; birthday: string | null; care_notes: string } }) {
  return <>
    <div className={formGrid}>
      <Label title="Nome do pet"><input name="name" className={field} required maxLength={120} defaultValue={pet?.name} /></Label>
      <Label title="Espécie"><input name="species" className={field} placeholder="Ex. cão ou gato" required maxLength={120} defaultValue={pet?.species} /></Label>
      <Label title="Raça"><input name="breed" className={field} maxLength={120} defaultValue={pet?.breed} /></Label>
      <Label title="Porte"><input name="size" className={field} placeholder="Ex. médio" maxLength={40} defaultValue={pet?.size} /></Label>
      <Label title="Nascimento"><input name="birthday" type="date" className={field} defaultValue={pet?.birthday ?? ""} /></Label>
    </div>
    <Label title="Orientações internas de manejo"><textarea name="notes" className={field} rows={3} maxLength={2000} defaultValue={pet?.care_notes} /></Label>
  </>;
}
function ServiceFields({ service }: { service?: { name: string; category: PetCategory; price_cents: number; duration_minutes: number; capacity: number; return_days: number | null } }) {
  return <div className={formGrid}>
    <Label title="Nome do serviço"><input name="name" className={field} required maxLength={120} defaultValue={service?.name} /></Label>
    <Label title="Categoria"><select name="category" className={field} defaultValue={service?.category ?? "grooming"}>
      {Object.entries(categories).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select></Label>
    <Label title="Valor do serviço (R$)"><input name="price" className={field} inputMode="decimal" required defaultValue={service ? (service.price_cents / 100).toFixed(2) : undefined} /></Label>
    <Label title="Duração padrão (minutos)"><input name="duration" type="number" className={field} min={5} max={43200} required defaultValue={service?.duration_minutes ?? 60} /></Label>
    <Label title="Vagas simultâneas"><input name="capacity" type="number" className={field} min={1} max={300} required defaultValue={service?.capacity ?? 1} /></Label>
    <Label title="Retorno sugerido (dias)"><input name="returnDays" type="number" className={field} min={0} max={365} defaultValue={service?.return_days ?? 0} /></Label>
  </div>;
}
function SlotFields({ day, time, end, endTime }: { day: string; time?: string; end?: string; endTime?: string }) {
  return <>
    <div className={formGrid}>
      <Label title="Data de entrada"><input name="day" type="date" className={field} required defaultValue={day} /></Label>
      <Label title="Horário de entrada"><input name="time" type="time" className={field} required defaultValue={time} /></Label>
      <Label title="Data de saída"><input name="endDay" type="date" className={field} defaultValue={end} /></Label>
      <Label title="Horário de saída"><input name="endTime" type="time" className={field} defaultValue={endTime} /></Label>
    </div>
    <p className="text-sm text-text-2">Para usar a duração cadastrada, deixe a saída em branco. Informe data e horário de saída para estadas de duração diferente.</p>
  </>;
}

export default async function Page({ searchParams }: { searchParams: Promise<{ guia?: string; tutor?: string; busca?: string; reserva?: string; pet?: string }> }) {
  const actor = await getSessionOrNull();
  if (!actor || !canUseModule(actor, "petshop") || needsConversationFilter(actor) || !await petshopEnabled(actor.organizationId)) notFound();
  const query = await searchParams;
  const tab = (query.guia ?? "inicio") as Tab;
  if (!Object.hasOwn(tabs, tab)) notFound();
  const bookingId = z.uuid().safeParse(query.reserva);
  const petId = z.uuid().safeParse(query.pet);
  const write = canUseModule(actor, "petshop", true);
  const contacts = canUseModule(actor, "contacts");
  const pipeline = canUseModule(actor, "pipeline");
  const finance = asaasEnabled() && canUseModule(actor, "finance");
  const org = actor.organizationId;
  const [settings, taskModule, rows] = await Promise.all([
    getSettings(org),
    tasksEnabled(org),
    petshopWorkspace(org, { tutor: query.tutor, search: query.busca, booking: bookingId.data, focus: petId.data }, contacts, pipeline),
  ]);
  const reminders = taskModule && canUseModule(actor, "tasks", true);
  const { timezone } = settings;
  const now = new Date();
  const today = dayIsoInTz(now, timezone);
  const data = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: timezone });
  const activePets = rows.pets.filter(p => !p.archived);
  const activeServices = rows.services.filter(s => s.active);
  const ongoing = rows.bookings.filter(b => b.status !== "cancelled" && b.status !== "picked_up");
  const todayRows = ongoing.filter(b => dayIsoInTz(new Date(b.starts_at), timezone) <= today && dayIsoInTz(new Date(b.ends_at), timezone) >= today);
  const ready = ongoing.filter(b => b.status === "ready");
  const selected = rows.bookings.find(b => b.id === bookingId.data);
  const selectedPet = rows.pets.find(p => p.id === petId.data);
  const at = (date: Date) => data.format(new Date(date));
  const listParams: Record<string, string> = query.tutor ? { tutor: query.tutor } : {};
  const leadOptions = <Label title="Negociação vinculada"><select name="lead" className={field}>
    <option value="">Sem negociação</option>
    {rows.leads.map(l => <option key={l.id} value={l.id}>{l.name} · {l.stage}</option>)}
  </select></Label>;
  const petOptions = <Label title="Pet"><select name="pet" className={field} defaultValue={selectedPet?.id ?? ""} required>
    <option value="">Selecione</option>{activePets.map(p => <option key={p.id} value={p.id}>{p.name} · {p.tutor_name}</option>)}
  </select></Label>;
  const servicesOptions = <Label title="Serviço"><select name="service" className={field} required>
    <option value="">Selecione</option>{activeServices.map(s => <option key={s.id} value={s.id}>{s.name} · {money.format(s.price_cents / 100)}</option>)}
  </select></Label>;
  const filter = <form action={path} className="flex max-w-2xl flex-wrap items-end gap-2">
    <input type="hidden" name="guia" value={tab} />
    {query.tutor && <input type="hidden" name="tutor" value={query.tutor} />}
    <Label title="Buscar pet ou tutor"><input name="busca" className={field} maxLength={120} defaultValue={query.busca} /></Label>
    <button className="min-h-10 rounded-lg border px-3 text-sm font-semibold">Buscar</button>
    {(query.busca || query.tutor) && <Link href={section(tab)} className="self-center text-sm underline">Limpar filtro</Link>}
  </form>;
  const bookingList = (bookings: readonly (typeof rows.bookings)[number][]) => bookings.length ? <ul className="divide-y">
    {bookings.map(b => <li key={b.id}><Link href={section("reservas", { ...listParams, reserva: b.id })} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <span className="min-w-0"><strong className="break-words">{b.pet} · {b.service_name}</strong><span className="block text-sm text-text-2">{b.tutor} · {at(b.starts_at)}</span></span>
      <span className="flex items-center gap-2 text-sm text-brand-text">{petStatuses[b.status]}<ChevronRight size={15} aria-hidden /></span>
    </Link></li>)}
  </ul> : <p className="text-sm text-text-2">Nenhuma reserva para exibir.</p>;

  return <main className="mx-auto max-w-7xl space-y-5 p-4 md:p-7">
    <PageHeader businessModule icon={PawPrint} title="Pet shops" description="Gerencie pets, reservas, estadas e retornos no CRM." />
    <nav className="flex flex-wrap gap-2 border-b pb-3" aria-label="Seções de Pet shops">
      {(Object.entries(tabs) as [Tab, string][]).map(([key, label]) => <Link key={key} href={section(key, listParams)} aria-current={tab === key ? "page" : undefined}
        className={`rounded-lg border px-3 py-2 text-sm font-semibold ${tab === key ? "border-brand-soft bg-brand-tint text-brand-text" : "border-transparent hover:border-border"}`}>{label}</Link>)}
    </nav>
    {tab !== "inicio" && tab !== "servicos" && filter}
    {tab === "inicio" && <>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { title: "Pets ativos", value: activePets.length, icon: PawPrint, href: "pets" },
          { title: "Reservas para hoje", value: todayRows.length, icon: CalendarDays, href: "reservas" },
          { title: "Prontos para retirada", value: ready.length, icon: PackageCheck, href: "reservas" },
          { title: "Retornos próximos", value: rows.renewals.length, icon: Clock3, href: "inicio" },
        ].map(({ title, value, icon: Icon, href }) => <li key={title}>
          <Link href={section(href as Tab, listParams)} className="flex h-full items-center gap-3 rounded-2xl border bg-card p-4 hover:border-brand-soft">
            <Icon className="size-9 shrink-0 rounded-xl bg-brand-tint p-2 text-brand-text" aria-hidden />
            <span><strong className="block text-2xl tabular-nums">{value}</strong><span className="text-sm text-text-2">{title}</span></span>
          </Link>
        </li>)}
      </ul>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Atendimentos de hoje">{bookingList(todayRows)}</Panel>
        <Panel title="Retornos próximos">
          {rows.renewals.length ? <ul className="divide-y">{rows.renewals.map(row => <li key={row.id}>
            <Link href={section("reservas", { ...listParams, reserva: row.id })} className="flex items-center justify-between gap-3 py-3">
              <span><strong>{row.pet} · {row.service}</strong><span className="block text-sm text-text-2">Retorno sugerido em {brDate(dayIsoInTz(new Date(row.due), timezone))}</span></span><ChevronRight size={16} aria-hidden />
            </Link>
          </li>)}</ul> : <p className="text-sm text-text-2">Nenhum retorno sugerido para os próximos sete dias.</p>}
        </Panel>
      </div>
    </>}
    {tab === "pets" && <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="Pets cadastrados">
        {rows.pets.length ? <ul className="divide-y">{rows.pets.map(p => <li key={p.id}>
          <Link className="flex items-center justify-between gap-3 py-3" href={section("pets", { ...listParams, pet: p.id })}>
            <span><strong>{p.name}</strong><span className="block text-sm text-text-2">{[p.species, p.breed, p.tutor_name, p.archived && "Arquivado"].filter(Boolean).join(" · ")}</span></span>
            <ChevronRight size={16} aria-hidden />
          </Link>
        </li>)}</ul> : <p className="text-sm text-text-2">Nenhum pet encontrado.</p>}
      </Panel>
      {selectedPet ? <Panel title={selectedPet.name}>
        <div className="flex flex-wrap gap-3 text-sm text-brand-text">
          {contacts && <Link className="underline" href={"/contacts?contato=" + encodeURIComponent(selectedPet.tutor)}>Abrir ficha do tutor</Link>}
          <Link className="underline" href={section("pets", { tutor: selectedPet.tutor })}>Outros pets do tutor</Link>
          <Link className="underline" href={section("reservas", { tutor: selectedPet.tutor, pet: selectedPet.id })}>Reservas do tutor</Link>
        </div>
        {write && contacts ? <Operation op="editPet" id={selectedPet.id} label="Salvar ficha"><PetFields pet={selectedPet} /></Operation>
          : <p className="whitespace-pre-wrap break-words text-sm">{selectedPet.care_notes || "Sem orientação de manejo cadastrada."}</p>}
        {write && <div className="flex flex-wrap gap-3 border-t pt-3">
          <Operation op="archivePet" id={selectedPet.id} label={selectedPet.archived ? "Reativar pet" : "Arquivar pet"}><input type="hidden" name="value" value={String(!selectedPet.archived)} /></Operation>
          {!selectedPet.archived && selectedPet.birthday && reminders && <Operation op="birthday" id={selectedPet.id} label="Criar lembrete de aniversário" />}
        </div>}
      </Panel> : write && contacts ? <Panel title="Cadastrar pet">
        <Operation op="pet" label="Cadastrar pet">
          <Label title="Tutor"><select name="tutor" className={field} required defaultValue={query.tutor ?? ""}>
            <option value="">Selecione um contato</option>{rows.contacts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></Label>
          <PetFields />
        </Operation>
      </Panel> : null}
    </div>}
    {tab === "servicos" && <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="Catálogo de serviços">
        {rows.services.length ? <ul className="divide-y">{rows.services.map(s => <li key={s.id} className="space-y-3 py-4">
          <div className="flex flex-wrap justify-between gap-2"><div><strong>{s.name}</strong><p className="text-sm text-text-2">{[categories[s.category], money.format(s.price_cents / 100), `${s.capacity} vagas`, !s.active && "Inativo"].filter(Boolean).join(" · ")}</p></div>
            {write && <Operation op="toggleService" id={s.id} label={s.active ? "Desativar" : "Reativar"}><input type="hidden" name="value" value={String(!s.active)} /></Operation>}
          </div>
          {write && <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-semibold">Editar serviço</summary>
            <div className="pt-3"><Operation op="editService" id={s.id} label="Salvar serviço"><ServiceFields service={s} /></Operation></div>
          </details>}
        </li>)}</ul> : <p className="text-sm text-text-2">Nenhum serviço cadastrado.</p>}
      </Panel>
      {write && <Panel title="Novo serviço"><Operation op="service" label="Criar serviço"><ServiceFields /></Operation></Panel>}
    </div>}
    {tab === "pacotes" && <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="Saldo dos pacotes">
        {rows.packages.length ? <ul className="divide-y">{rows.packages.map(p => <li key={p.id} className="space-y-2 py-3">
          <strong>{p.title}</strong>
          <p className="text-sm text-text-2">{p.pet} · {p.tutor} · {p.service} · {money.format(p.price_cents / 100)}</p>
          <p className="text-sm">{p.credits - p.reserved - p.consumed} disponíveis · {p.reserved} reservados · {p.consumed} usados{p.expires_on && ` · Validade ${brDate(p.expires_on)}`}</p>
          {finance && p.lead_id && <Link className="text-sm text-brand-text underline" href={"/pipeline/" + encodeURIComponent(p.lead_id) + "/cobrancas"}>Abrir cobranças da negociação</Link>}
        </li>)}</ul> : <p className="text-sm text-text-2">Nenhum pacote cadastrado.</p>}
      </Panel>
      {write && <Panel title="Novo pacote">
        <Operation op="package" label="Registrar pacote">
          <div className={formGrid}>{petOptions}{servicesOptions}
            <Label title="Nome do pacote"><input name="title" className={field} required maxLength={120} /></Label>
            <Label title="Créditos de atendimento"><input name="credits" type="number" className={field} min={1} max={200} required /></Label>
            <Label title="Valor total (R$)"><input name="price" className={field} inputMode="decimal" required /></Label>
            <Label title="Data de compra"><input name="day" type="date" className={field} defaultValue={today} required /></Label>
            <Label title="Válido até"><input name="expires" type="date" className={field} /></Label>
          </div>
          {pipeline && leadOptions}
        </Operation>
      </Panel>}
    </div>}
    {tab === "reservas" && <>
      {selected && <Panel title={selected.pet + " · " + selected.service_name}>
        <p className="text-sm text-text-2">{selected.tutor} · {at(selected.starts_at)} a {at(selected.ends_at)} · {petStatuses[selected.status]}</p>
        <div className="flex flex-wrap gap-3 text-sm">
          <Link className="text-brand-text underline" href={section("pets", { pet: selected.pet_id })}>Abrir ficha do pet</Link>
          {selected.lead_id && pipeline && <Link className="text-brand-text underline" href={"/pipeline?lead=" + encodeURIComponent(selected.lead_id)}>Abrir negociação</Link>}
          {selected.lead_id && finance && <Link className="text-brand-text underline" href={"/pipeline/" + encodeURIComponent(selected.lead_id) + "/cobrancas"}>Abrir cobranças</Link>}
          {selected.package_id && <Link className="text-brand-text underline" href={section("pacotes", { tutor: selected.contact_id })}>Consultar pacote</Link>}
          {selected.return_task_id && taskModule && <Link className="text-brand-text underline" href={"/tarefas/" + selected.return_task_id}>Abrir tarefa de retorno</Link>}
        </div>
        {write && <div className="flex flex-wrap gap-2">
          {allowedPetTransitions(selected.status).map(status => <Operation key={status} op="status" id={selected.id} label={status === "cancelled" ? "Cancelar reserva" : "Marcar " + petStatuses[status].toLowerCase()}>
            <input type="hidden" name="status" value={status} /><input type="hidden" name="expected" value={selected.status} />
          </Operation>)}
          {reminders && selected.status === "picked_up" && !selected.return_task_id && <Operation op="followup" id={selected.id} label="Criar tarefa de retorno" />}
        </div>}
        {write && selected.status === "booked" && <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-semibold">Reagendar reserva</summary>
          <div className="pt-3"><Operation op="reschedule" id={selected.id} label="Salvar novo horário">
            <SlotFields day={dayIsoInTz(new Date(selected.starts_at), timezone)} time={timeInTz(new Date(selected.starts_at).toISOString(), timezone)}
              end={dayIsoInTz(new Date(selected.ends_at), timezone)} endTime={timeInTz(new Date(selected.ends_at).toISOString(), timezone)} />
          </Operation></div>
        </details>}
        <ul className="flex flex-wrap gap-2 border-t pt-3" aria-label="Histórico de etapas">
          {rows.events.map(event => <li key={event.id} className="rounded-lg border px-2 py-1 text-xs text-text-2">{petStatuses[event.status]} · {at(event.created_at)}</li>)}
        </ul>
      </Panel>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Agenda de reservas">{bookingList(rows.bookings)}</Panel>
        {write && <Panel title="Nova reserva">
          {activePets.length && activeServices.length ? <Operation op="book" label="Agendar atendimento">
            <div className={formGrid}>{petOptions}{servicesOptions}</div>
            <SlotFields day={today} />
            <Label title="Usar crédito de pacote"><select name="package" className={field}><option value="">Reserva avulsa</option>
              {rows.packages.filter(p => p.credits > p.consumed + p.reserved).map(p => <option key={p.id} value={p.id}>{p.pet} · {p.title} · {p.credits - p.consumed - p.reserved} disponíveis</option>)}
            </select></Label>
            {pipeline && leadOptions}
          </Operation> : <p className="text-sm text-text-2"><Scissors className="mr-1 inline" size={16} aria-hidden />Cadastre pelo menos um pet e um serviço ativo para abrir uma reserva.</p>}
        </Panel>}
      </div>
    </>}
  </main>;
}
