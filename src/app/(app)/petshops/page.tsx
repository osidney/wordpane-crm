import { visibleFollowups } from "@/server/business-followup";
import { businessSchedule } from "@/lib/business-agenda";
import { BusinessWorkspace, BusinessNavigation, BusinessMetric, BusinessSummary, BusinessSection as Panel } from "@/components/ui/business-workspace";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RecordStatus } from "@/components/ui/record-status";
import { PageControls } from "@/components/ui/page-controls";
import { EmptyState } from "@/components/ui/empty-state";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3, LayoutDashboard, PackageCheck, PawPrint, Scissors } from "lucide-react";
import { formFieldClass as field } from "@/components/ui/form-field";
import { Button, buttonVariants } from "@/components/ui/button";
import { agendaEnabled } from "@/server/agenda/flag";
import { petshopQuery } from "./filters";
import { ReservationFields } from "./reservation-fields";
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
const tabIcons = {inicio:LayoutDashboard, reservas:CalendarDays, pets:PawPrint, servicos:Scissors, pacotes:PackageCheck};
const actionLink = buttonVariants({ variant: "outline", size: "sm" });
const formGrid = "grid gap-3 sm:grid-cols-2";
const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brDate = (iso: string | null) => iso?.split("-").reverse().join("/");
function section(tab: Tab, params: Record<string, string> = {}) {
  return path + "?" + new URLSearchParams({ guia: tab, ...params });
}
function Label({ title, children }: { title: string; children: ReactNode }) {
  return <label className="grid min-w-0 gap-1 text-sm font-medium">{title}{children}</label>;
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
function SlotFields({ day, time, end, endTime, today }: { day: string; time?: string; end?: string; endTime?: string; today: string }) {
  return <>
    <div className={formGrid}>
      <Label title="Data de entrada"><input name="day" type="date" className={field} min={today} required defaultValue={day} /></Label>
      <Label title="Horário de entrada"><input name="time" type="time" className={field} required defaultValue={time} /></Label>
      <Label title="Data de saída"><input name="endDay" type="date" min={today} className={field} defaultValue={end} /></Label>
      <Label title="Horário de saída"><input name="endTime" type="time" className={field} defaultValue={endTime} /></Label>
    </div>
    <p className="text-sm text-text-2">Para usar a duração cadastrada, deixe a saída em branco. Informe data e horário de saída para estadas de duração diferente.</p>
  </>;
}

export default async function Page({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const actor = await getSessionOrNull();
  if (!actor || !canUseModule(actor, "petshop") || needsConversationFilter(actor) || !await petshopEnabled(actor.organizationId)) notFound();
  const parsed = petshopQuery.safeParse(await searchParams);
  if (!parsed.success || !Object.hasOwn(tabs,parsed.data.guia)) notFound();
  const query = parsed.data, tab = query.guia as Tab;
  const agenda = agendaEnabled() && canUseModule(actor,"calendar");
  const write = canUseModule(actor, "petshop", true);
  const contacts = canUseModule(actor, "contacts");
  const pipeline = canUseModule(actor, "pipeline");
  const finance = asaasEnabled() && canUseModule(actor, "finance");
  const org = actor.organizationId;
  const {timezone} = await getSettings(org);
  const today = dayIsoInTz(new Date(), timezone);
  const [taskModule, rows] = await Promise.all([
    canUseModule(actor,"tasks") && tasksEnabled(org),
    petshopWorkspace(org, {
      tutor:query.tutor, search:tab==="inicio"?"":query.busca, booking:tab==="reservas"?query.reserva:undefined,
      focus:query.pet, credit:query.pacote, service:query.servico, timezone,
      status:tab==="inicio"?"open":tab==="reservas"?query.situacao:undefined,
      day:tab==="inicio"?today:tab==="reservas"?query.data:undefined,
      archived:tab==="pets"&&query.cadastro ? query.cadastro==="arquivados":undefined,
      tab,write,renewalPage:query.retornos,
    }, write&&contacts&&tab==="pets", write&&pipeline&&(tab==="pacotes"||tab==="reservas")),
  ]);
  const reminders = contacts && taskModule && canUseModule(actor, "tasks", true);
  const data = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: timezone });
  const activePets = rows.pets.filter(p => !p.archived);
  const activeServices = rows.services.filter(s => s.active);
  const selected = rows.bookings.find(b => b.id === query.reserva);
  const returns = rows.renewals ?? [];
  const taskAccess = await visibleFollowups(actor,[selected?.return_task_id??null,...returns.map(item=>item.task)]);
  const totalReturns = returns[0]?.total ?? 0;
  const selectedPet = rows.pets.find(p => p.id === query.pet);
  const selectedPackage = rows.packages.find(p => p.id === query.pacote);
  const at = (date: Date) => data.format(new Date(date));
  const listParams: Record<string, string> = query.tutor ? { tutor: query.tutor } : {};
  const returnPage = (page:number) => section("inicio",{...listParams,retornos:String(page)})+"#retornos";
  const filters:Record<string,string> = {...listParams};
  if (query.busca && tab!=="inicio") filters.busca=query.busca;
  if (tab==="reservas" && query.situacao) filters.situacao=query.situacao;
  if (tab==="reservas" && query.data) filters.data=query.data;
  if (tab==="pets" && query.cadastro) filters.cadastro=query.cadastro;
  const fields = (booking:boolean) => <ReservationFields
    pets={activePets.map(p=>({id:p.id,tutor:p.tutor,label:p.name+" · "+p.tutor_name}))}
    services={activeServices.map(s=>({id:s.id,category:s.category,label:s.name+" · "+s.duration_minutes+" min · "+money.format(s.price_cents/100)}))}
    leads={rows.leads} today={today}
    packages={booking?rows.packages.map(({id,title,pet_id,service_id,expires_on,purchased_on,credits,consumed,reserved})=>
      ({id,title,pet_id,service_id,expires_on,purchased_on,credits,consumed,reserved})):undefined}
    initial={{pet:activePets.find(p=>p.id===query.pet)?.id, service:activeServices.find(s=>s.id===query.servico)?.id,
      credit:booking?query.pacote:undefined, day:query.data && query.data>=today ? query.data:today}}/>;
  const prerequisites=<div className="grid gap-2 text-sm text-text-2">
    <p><Scissors className="mr-1 inline" size={16} aria-hidden />É necessário selecionar um pet e um serviço ativos.</p>
    {!activePets.length && <Link className="text-brand-text underline" href={section("pets",listParams)}>Consultar pets e tutores</Link>}
    {!activeServices.length && <Link className="text-brand-text underline" href={section("servicos")}>Abrir catálogo de serviços</Link>}
  </div>;
  const filter = <form action={path} key={section(tab,filters)} className="flex flex-wrap items-end gap-2 [&>label]:flex-[1_1_10rem]">
    <input type="hidden" name="guia" value={tab} />
    {query.tutor && <input type="hidden" name="tutor" value={query.tutor} />}
    <Label title={tab==="servicos"?"Buscar serviço":tab==="pacotes"?"Pet, tutor ou pacote":tab==="reservas"?"Pet, tutor ou serviço":"Pet ou tutor"}><input name="busca" type="search" placeholder="Buscar por nome" className={field} maxLength={120} defaultValue={query.busca} /></Label>
    {tab==="reservas" && <>
      <Label title="Data do atendimento"><input type="date" name="data" className={field} defaultValue={query.data}/></Label>
      <Label title="Situação"><select name="situacao" className={field} defaultValue={query.situacao??""}>
        <option value="">Todas</option><option value="open">Em aberto</option>
        {Object.entries(petStatuses).map(([id,label])=><option value={id} key={id}>{label}</option>)}
      </select></Label>
    </>}
    {tab==="pets" && <Label title="Cadastro"><select name="cadastro" className={field} defaultValue={query.cadastro??""}>
      <option value="">Todos</option><option value="ativos">Ativos</option><option value="arquivados">Arquivados</option>
    </select></Label>}
    <Button variant="outline">Filtrar</Button>
    {Object.keys(filters).length>0 && <Link href={section(tab)} className={buttonVariants({variant:"ghost"})}>Limpar filtros</Link>}
  </form>;
  const bookingList = (bookings: readonly (typeof rows.bookings)[number][]) => bookings.length ? <ul className="divide-y">
    {bookings.map(b => <li key={b.id}><Link aria-current={selected?.id===b.id?"true":undefined} href={section("reservas", { ...filters, reserva: b.id })+"#reserva"} className="flex flex-wrap items-center justify-between gap-3 py-3">
      <span className="min-w-0"><strong className="break-words">{b.pet} · {b.service_name}</strong><span className="block text-sm text-text-2">{b.tutor} · {at(b.starts_at)}</span></span>
      <span className="flex items-center gap-2">
        <RecordStatus tone={b.status==="ready"?"active":b.status==="in_progress"||b.status==="received"?"attention":"neutral"}>{petStatuses[b.status]}</RecordStatus>
        <ChevronRight size={15} aria-hidden />
      </span>
    </Link></li>)}
  </ul> : <EmptyState icon={CalendarDays} title={tab==="inicio"?"Nenhum atendimento em aberto hoje":"Nenhuma reserva encontrada"}
    description={tab==="inicio"?"Consulte a agenda completa para ver outras datas.":"Confira os filtros e a data selecionada."}/>;

  return <BusinessWorkspace>
    <PageHeader businessModule icon={PawPrint} title="Pet shops" description="Gerencie pets, reservas, estadas e retornos no CRM."
      actions={<>
        {agenda && <Link href={businessSchedule("petshop")} className={buttonVariants({variant:"outline"})}><CalendarDays size={16} aria-hidden/>Ver na Agenda</Link>}
        {write && tab==="inicio" && <Link href={section("reservas",listParams)+"#nova-reserva"} className={buttonVariants()}>Nova reserva</Link>}
      </>}/>
    <BusinessNavigation label="Seções de Pet shops">
      {(Object.entries(tabs) as [Tab, string][]).map(([key, label]) => {
        const Icon=tabIcons[key];
        return <Link key={key} href={section(key, listParams)} aria-current={tab === key ? "page" : undefined}><Icon size={15} aria-hidden/>{label}</Link>;
      })}
    </BusinessNavigation>
    {tab === "inicio" && query.tutor&&<Link href={section("inicio")} className="text-sm text-brand-text underline">Ver todos os tutores</Link>}
    {tab === "inicio" && <>
      <BusinessSummary as="ul">
        {[
          { title: "Pets ativos", value: rows.overview?.pets??0, icon: PawPrint, href: section("pets",{...listParams,cadastro:"ativos"}) },
          { title: "Reservas para hoje", value: rows.overview?.today??0, icon: CalendarDays, href: section("reservas",{...listParams,data:today,situacao:"open"}) },
          { title: "Prontos para retirada", value: rows.overview?.ready??0, icon: PackageCheck, href: section("reservas",{...listParams,situacao:"ready"}) },
          { title: "Retornos pendentes", value: !returns.length&&query.retornos>1?"—":totalReturns, icon: Clock3, href: returnPage(1) },
        ].map(({ title, value, icon: Icon, href }) => <li key={title}>
          <Link href={href} className="block h-full"><BusinessMetric label={title} value={value} icon={Icon}/></Link>
        </li>)}
      </BusinessSummary>
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <Panel title="Atendimentos de hoje" actions={<Link className={actionLink} href={section("reservas",{...listParams,data:today,situacao:"open"})}>Ver reservas</Link>}>{bookingList(rows.bookings)}</Panel>
        <Panel id="retornos" title="Retornos pendentes">
          {returns.length ? <>
            <p className="text-sm text-text-2">Retornos em atraso ou previstos para os próximos sete dias, sem nova reserva.</p>
            <ul className="divide-y">{returns.map(row => <li key={row.id} className="grid gap-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={section("reservas", { ...listParams, reserva: row.id })+"#reserva"} className="font-semibold hover:underline">{row.pet} · {row.service}</Link>
                <RecordStatus tone={row.due<today?"attention":row.due===today?"active":"neutral"}>{row.due<today?"Em atraso":row.due===today?"Hoje":"Previsto"}</RecordStatus>
              </div>
              <p className="text-sm text-text-2">{row.tutor} · {brDate(row.due)}</p>
              <div className="flex flex-wrap items-center gap-2">
                {write && row.active && <Link className={actionLink}
                  href={section("reservas",{pet:row.pet_id,tutor:row.contact_id,servico:row.service_id,data:row.due<today?today:row.due})+"#nova-reserva"}>Agendar retorno</Link>}
                {row.task && taskAccess.has(row.task) && <Link className={actionLink} href={"/tarefas/"+row.task}>Ver tarefa</Link>}
                {write && reminders && !row.task && <Operation op="followup" id={row.id} label="Criar tarefa de retorno"/>}
                {!row.active && <span className="text-xs text-text-2">Serviço inativo</span>}
              </div>
            </li>)}</ul>
          </> : <EmptyState icon={Clock3} title={query.retornos>1?"Nenhum retorno nesta página":"Retornos em dia"}/>}
          <PageControls label="Páginas de retornos" page={query.retornos}
            previous={query.retornos>1&&<Link href={returnPage(query.retornos-1)}><ChevronLeft aria-hidden/>Anterior</Link>}
            next={totalReturns>query.retornos*10&&<Link href={returnPage(query.retornos+1)}>Próxima<ChevronRight aria-hidden/></Link>}/>
        </Panel>
      </div>
    </>}
    {tab === "pets" && <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="Pets cadastrados" actions={contacts && write && <Link className={actionLink} href={section("pets",listParams)+"#novo-pet"}>Novo pet</Link>}>
        {filter}
        {rows.pets.length ? <ul className="divide-y">{rows.pets.map(p => <li key={p.id}>
          <Link className="flex items-center justify-between gap-3 py-3" aria-current={selectedPet?.id===p.id?"true":undefined} href={section("pets", { ...filters, pet: p.id })+"#pet"}>
            <span><strong>{p.name}</strong><span className="block text-sm text-text-2">{[p.species, p.breed, p.tutor_name, p.archived && "Arquivado"].filter(Boolean).join(" · ")}</span></span>
            <ChevronRight size={16} aria-hidden />
          </Link>
        </li>)}</ul> : <p className="text-sm text-text-2">Nenhum pet encontrado.</p>}
      </Panel>
      {selectedPet ? <Panel key={selectedPet.id} id="pet" title={selectedPet.name} actions={<Link className={actionLink} href={section("pets",filters)}>Fechar ficha</Link>}>
        <p className="text-sm text-text-2">{[selectedPet.tutor_name,selectedPet.species,selectedPet.breed,selectedPet.size,selectedPet.birthday&&"Nascimento em "+brDate(selectedPet.birthday),selectedPet.archived&&"Arquivado"].filter(Boolean).join(" · ")}</p>
        <div className="flex flex-wrap gap-3 text-sm text-brand-text">
          {contacts && <Link className="underline" href={"/contacts?contato=" + encodeURIComponent(selectedPet.tutor)}>Abrir ficha do tutor</Link>}
          <Link className="underline" href={section("pets", { tutor: selectedPet.tutor })}>Outros pets do tutor</Link>
          <Link className="underline" href={section("reservas", { tutor: selectedPet.tutor, pet: selectedPet.id })}>Reservas do tutor</Link>
          <Link className="underline" href={section("pacotes", { tutor: selectedPet.tutor, pet: selectedPet.id })}>Pacotes do tutor</Link>
          {write&&!selectedPet.archived&&<Link className="underline" href={section("reservas",{tutor:selectedPet.tutor,pet:selectedPet.id})+"#nova-reserva"}>Agendar serviço</Link>}
        </div>
        {write && contacts ? <Operation op="editPet" id={selectedPet.id} label="Salvar ficha"><PetFields pet={selectedPet} /></Operation>
          : <p className="whitespace-pre-wrap break-words text-sm">{selectedPet.care_notes || "Sem orientação de manejo cadastrada."}</p>}
        {write && <div className="flex flex-wrap gap-3 border-t pt-3">
          <Operation op="archivePet" id={selectedPet.id} label={selectedPet.archived ? "Reativar pet" : "Arquivar pet"}><input type="hidden" name="value" value={String(!selectedPet.archived)} /></Operation>
          {!selectedPet.archived && selectedPet.birthday && reminders && <Operation op="birthday" id={selectedPet.id} label="Criar lembrete de aniversário" />}
        </div>}
      </Panel> : write && contacts ? <Panel id="novo-pet" title="Cadastrar pet">
        {rows.contacts.length ? <Operation op="pet" label="Cadastrar pet">
          <Label title="Tutor"><select name="tutor" className={field} required defaultValue={query.tutor ?? ""}>
            <option value="">Selecione um contato</option>{rows.contacts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></Label>
          <PetFields />
        </Operation> : <p className="text-sm text-text-2">Nenhum tutor encontrado. Revise a busca ou <Link className="underline" href="/contacts">abra Contatos</Link>.</p>}
      </Panel> : null}
    </div>}
    {tab === "servicos" && <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="Catálogo de serviços" actions={write&&<Link className={actionLink} href="#novo-servico">Novo serviço</Link>}>
        {filter}
        {rows.services.length ? <ul className="divide-y">{rows.services.map(s => <li key={s.id} className="space-y-3 py-4">
          <div className="flex flex-wrap justify-between gap-2"><div><strong>{s.name}</strong><p className="text-sm text-text-2">{[categories[s.category], money.format(s.price_cents / 100), `${s.duration_minutes} min`, `${s.capacity} vagas`, s.return_days&&"Retorno em "+s.return_days+" dias", !s.active && "Inativo"].filter(Boolean).join(" · ")}</p></div>
            {write && <Operation op="toggleService" id={s.id} label={s.active ? "Desativar" : "Reativar"}><input type="hidden" name="value" value={String(!s.active)} /></Operation>}
          </div>
          {write && <details className="rounded-lg border p-3"><summary className="cursor-pointer text-sm font-semibold">Editar serviço</summary>
            <div className="pt-3"><Operation op="editService" id={s.id} label="Salvar serviço"><ServiceFields service={s} /></Operation></div>
          </details>}
        </li>)}</ul> : <p className="text-sm text-text-2">Nenhum serviço cadastrado.</p>}
      </Panel>
      {write && <Panel id="novo-servico" title="Novo serviço"><Operation op="service" label="Criar serviço"><ServiceFields /></Operation></Panel>}
    </div>}
    {tab === "pacotes" && <div className="grid items-start gap-4 lg:grid-cols-2">
      <Panel title="Saldo dos pacotes" actions={write&&<Link className={actionLink} href="#novo-pacote">Novo pacote</Link>}>
        {filter}
        {query.pacote&&!selectedPackage&&<p role="status" className="text-sm text-text-2">Pacote indisponível nesta consulta.</p>}
        {rows.packages.length ? <ul className="divide-y">{rows.packages.map(p => <li id={"pacote-"+p.id} key={p.id} className={selectedPackage?.id===p.id?"space-y-2 rounded-lg bg-brand-tint p-3":"space-y-2 py-3"}>
          <Link className="font-semibold text-brand-text hover:underline" aria-current={selectedPackage?.id===p.id?"true":undefined} href={section("pacotes",{...filters,pacote:p.id})+"#pacote-"+p.id}>{p.title}</Link>
          <p className="text-sm text-text-2">{p.pet} · {p.tutor} · {p.service} · {money.format(p.price_cents / 100)}</p>
          <p className="text-sm">{p.expires_on&&p.expires_on<today?"Pacote vencido":!p.bookable?"Pet ou serviço inativo":(p.credits-p.reserved-p.consumed)+" disponíveis"} · {p.reserved} reservados · {p.consumed} usados{p.expires_on && ` · Validade ${brDate(p.expires_on)}`}</p>
          <div className="flex flex-wrap gap-3 text-sm text-brand-text">
            <Link className="underline" href={section("pets",{pet:p.pet_id})+"#pet"}>Ficha do pet</Link>
            {write && p.bookable && p.credits>p.reserved+p.consumed && (!p.expires_on||p.expires_on>=today) && <Link className="underline"
              href={section("reservas",{pet:p.pet_id,tutor:p.contact_id,pacote:p.id,servico:p.service_id,data:p.purchased_on>today?p.purchased_on:today})+"#nova-reserva"}>Agendar com crédito</Link>}
            {agenda&&p.expires_on&&p.credits>p.consumed&&<Link className="underline" href={businessSchedule("petshop",p.expires_on)}>Ver vencimento na Agenda</Link>}
            {pipeline&&p.lead_id&&<Link className="underline" href={"/pipeline?oferta="+encodeURIComponent(p.lead_id)}>Abrir negociação</Link>}
          {finance && p.lead_id && <Link className="text-sm text-brand-text underline" href={"/pipeline/" + encodeURIComponent(p.lead_id) + "/cobrancas"}>Abrir cobranças da negociação</Link>}
          </div>
        </li>)}</ul> : <p className="text-sm text-text-2">Nenhum pacote cadastrado.</p>}
      </Panel>
      {write && <Panel id="novo-pacote" title="Novo pacote">
        {activePets.length&&activeServices.length?<Operation key={query.pet} op="package" label="Registrar pacote">
          {fields(false)}
          <div className={formGrid}>
            <Label title="Nome do pacote"><input name="title" className={field} required maxLength={120} /></Label>
            <Label title="Créditos de atendimento"><input name="credits" type="number" className={field} min={1} max={200} required /></Label>
            <Label title="Valor total (R$)"><input name="price" className={field} inputMode="decimal" required /></Label>
            <Label title="Data de compra"><input name="day" type="date" className={field} defaultValue={today} required /></Label>
            <Label title="Válido até"><input name="expires" type="date" className={field} /></Label>
          </div>
        </Operation>:prerequisites}
      </Panel>}
    </div>}
    {tab === "reservas" && <>
      {query.reserva && !selected && <p role="status" className="text-sm text-text-2">Reserva indisponível. <Link className="underline" href={section("reservas")}>Voltar à lista</Link></p>}
      {selected && <Panel key={selected.id} id="reserva" title={selected.pet + " · " + selected.service_name} actions={<Link className={actionLink} href={section("reservas",filters)}>Fechar reserva</Link>}>
        {!selected.on_list&&<p role="status" className="text-sm text-text-2">Esta reserva está fora dos filtros atuais.</p>}
        <p className="text-sm text-text-2">{selected.tutor} · {at(selected.starts_at)} a {at(selected.ends_at)} · {petStatuses[selected.status]} · {selected.package_id?"Crédito de pacote":money.format(selected.price_cents/100)}</p>
        <div className="flex flex-wrap gap-3 text-sm">
          <Link className="text-brand-text underline" href={section("pets", { pet: selected.pet_id })+"#pet"}>Abrir ficha do pet</Link>
          {contacts && <Link className="text-brand-text underline" href={"/contacts?contato="+encodeURIComponent(selected.contact_id)}>Abrir tutor</Link>}
          {contacts && canUseModule(actor,"inbox") && <Link className="text-brand-text underline" href={"/inbox?"+new URLSearchParams({contact:selected.contact_id})}>Abrir conversa</Link>}
          {agenda && selected.status!=="cancelled"&&<Link className="text-brand-text underline" href={businessSchedule("petshop",dayIsoInTz(new Date(selected.starts_at),timezone))}>Ver na Agenda</Link>}
          {write && <Link className="text-brand-text underline" href={section("reservas",{pet:selected.pet_id,tutor:selected.contact_id,servico:selected.service_id})+"#nova-reserva"}>Agendar outro horário</Link>}
          {selected.lead_id && pipeline && <Link className="text-brand-text underline" href={"/pipeline?oferta=" + encodeURIComponent(selected.lead_id)}>Abrir negociação</Link>}
          {selected.lead_id && finance && <Link className="text-brand-text underline" href={"/pipeline/" + encodeURIComponent(selected.lead_id) + "/cobrancas"}>Abrir cobranças</Link>}
          {selected.package_id && <Link className="text-brand-text underline" href={section("pacotes", { tutor: selected.contact_id,pacote:selected.package_id })+"#pacote-"+selected.package_id}>Consultar pacote</Link>}
          {selected.return_task_id && taskAccess.has(selected.return_task_id) && <Link className="text-brand-text underline" href={"/tarefas/" + selected.return_task_id}>Abrir tarefa de retorno</Link>}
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
            <SlotFields today={today} day={dayIsoInTz(new Date(selected.starts_at), timezone)} time={timeInTz(new Date(selected.starts_at).toISOString(), timezone)}
              end={dayIsoInTz(new Date(selected.ends_at), timezone)} endTime={timeInTz(new Date(selected.ends_at).toISOString(), timezone)} />
          </Operation></div>
        </details>}
        <ul className="flex flex-wrap gap-2 border-t pt-3" aria-label="Histórico de etapas">
          {rows.events.map(event => <li key={event.id} className="rounded-lg border px-2 py-1 text-xs text-text-2">{petStatuses[event.status]} · {at(event.created_at)}</li>)}
        </ul>
      </Panel>}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Panel title="Agenda de reservas" actions={write&&<Link className={actionLink} href="#nova-reserva">Nova reserva</Link>}>
          {filter}
          {bookingList(rows.bookings.filter(item=>item.on_list))}
          {rows.bookings.length===180&&<p className="text-sm text-text-2">Exibindo até 180 reservas. Use os filtros para consultar outras datas.</p>}
        </Panel>
        {write && <Panel id="nova-reserva" title="Nova reserva">
          {activePets.length && activeServices.length ? <Operation key={[query.pet,query.servico,query.pacote,query.data,query.tutor,query.busca].join(":")} op="book" label="Agendar atendimento">
            {fields(true)}
          </Operation> : prerequisites}
        </Panel>}
      </div>
    </>}
  </BusinessWorkspace>;
}
