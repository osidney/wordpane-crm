import {businessLabel} from "@/lib/business-agenda";
import {canUseModule} from "@/lib/auth/crm-access";
import { Week, WeekRail } from "./week";
import { NewMeeting } from "./new-meeting";
import {extraTypes} from "./extra-types";
import {Program,Filters} from "./program";
import {displayAgendaTime, mergeAgendaEntries, matches,fields,type Selection} from "@/lib/agenda-unified";
import {addDaysISO} from "@/lib/time/slots";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Scale, CalendarDays, Dumbbell, Scissors, Stethoscope, PawPrint, CalendarX, CalendarRange, CheckSquare2, FileText, Mail, Megaphone, Radar, ChevronLeft, ChevronRight, Clock, LayoutGrid, Layers, ListChecks, MessageSquare, Receipt, Video } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { getSessionOrNull } from "@/lib/auth/session";
import { addMonths, datesOf, isIsoDate, longDayLabel, monthWeeks, rangeLabel, shiftRange, visibleRange, weekdayShortNames } from "@/lib/time/calendar";
import { todayInTz } from "@/lib/time/slots";
import { myTaskLists } from "@/server/tasks/lists";
import { AgendaFilter, ListFilter } from "./list-filter";
import { tasksEnabled } from "@/server/tasks/access";
import { agendaEnabled } from "@/server/agenda/flag";
import { getSettings } from "@/server/agenda/settings";
import { agendaEntries, type AgendaEntry } from "@/server/agenda/events";
import { googleAgendaForRange } from "@/server/agenda/google-calendar";
import { GoogleAgendaIcon, googleSource } from "./google-source";
import { agendaModuleKinds } from "@/server/agenda/module-events";
import { AgendaTimeline } from "./agenda-timeline";
import { MeetingDetails } from "@/components/bookings/meeting-history";
import { RefreshAgenda } from "./cancel";
import r from "@/components/routine.module.css";
import styles from "./agenda.module.css";

export const dynamic = "force-dynamic";

const types = {
  ...extraTypes,
  all: { label: "Tudo", icon: Layers },
  message: { label: "Mensagens", icon: MessageSquare },
  meet: { label: "Reuniões", icon: Video },
  google: googleSource,
  charge: { label: "Cobranças", icon: Receipt },
  task: { label: "Tarefas", icon: CheckSquare2 },
  action: { label: "Próximas ações", icon: ListChecks },
  proposal: { label: "Propostas", icon: FileText },
  campaign: { label: "Campanhas", icon: Megaphone },
  email: { label: "E-mails", icon: Mail },
  prospect: { label: "Prospecção", icon: Radar },
  gym: { label: "Turmas", icon: Dumbbell },
  barber: { label: "Barbearias", icon: Scissors },
  clinic: { label: "Clínicas", icon: Stethoscope },
  project: { label: "Projetos", icon: ListChecks },
  legal: { label: "Advocacia", icon: Scale },
  petshop: { label: "Pet shops", icon: PawPrint },
};
const views = {
  programacao:{label:"Programação",icon:ListChecks},
  dia: { label: "Dia", icon: CalendarDays },
  semana: { label: "Semana", icon: CalendarRange },
  mes: { label: "Mês", icon: LayoutGrid },
  ano: { label: "Ano", icon: Layers },
};
type Params = Selection & { prazo?:string; vista?: string; data?: string; tipo?: string; lista?: string; reuniao?: string };

export default async function Agenda({ searchParams }: { searchParams: Promise<Params> }) {
  if (!agendaEnabled()) notFound();
  const session = await getSessionOrNull();
  if (!session) redirect("/login");
  const [settings,showTasks,moduleKinds] = await Promise.all([
    getSettings(session.organizationId),
    tasksEnabled(session.organizationId),
    agendaModuleKinds(session.organizationId,session),
  ]);
  const { timezone } = settings;
  const params = await searchParams;
  const now = new Date();
  const today = todayInTz(now, timezone);
  const canMeet = canUseModule(session, "calendar", true) && canUseModule(session, "inbox", true);
  const day = isIsoDate(params.data) ? params.data : today;
  const view = !params.vista ? "semana" : params.vista==="programacao"||params.vista === "dia" || params.vista === "semana" || params.vista === "ano" ? params.vista : "mes";
  const year = day.slice(0, 4);
  const month = day.slice(0, 7);
  const span=params.prazo==="30"?30:7;
  const calendarRange = view==="programacao"?{from:day,to:addDaysISO(day,span-1)}: view === "ano" ? { from: year + "-01-01", to: year + "-12-31" } : visibleRange(view === "dia" ? "semana" : view, day);
  const [localEvents, lists, google] = await Promise.all([
    agendaEntries(session.organizationId, calendarRange.from, calendarRange.to, timezone, "all", showTasks ? session.userId : undefined, session, moduleKinds),
    showTasks ? myTaskLists(session) : [],
    googleAgendaForRange(session, calendarRange.from, calendarRange.to, settings),
  ]);
  const events = mergeAgendaEntries(localEvents, google.entries);
  const visibleTypes = Object.entries(types).filter(([key]) =>
    key === "google" ? google.status !== "off" || params.tipo === "google" :
    Object.hasOwn(extraTypes,key)?(key===params.tipo||events.some(e=>e.kind===key)):key === "task" ? showTasks : key === "proposal" || key === "campaign" || key === "email" || key === "prospect" || key === "gym" || key === "barber" || key === "clinic" || key === "petshop" || key === "project" || key === "legal"
      ? moduleKinds.has(key) : true,
  );
  const filter = params.tipo && visibleTypes.some(([key]) => key === params.tipo) ? params.tipo : "all";
  const listFilter = filter === "task" && (params.lista === "none" || lists.some(l => l.id === params.lista)) ? params.lista : "";
  const isInPeriod = (date: string) => {
    if (view === "dia") return date === day;
    if (view === "mes") return date.startsWith(month);
    return true;
  };
  const selection:Selection=Object.fromEntries(fields.flatMap(k=>typeof params[k]==="string"&&params[k]&&(k!=="modulo"||businessLabel(params[k]))?[ [k,params[k]] ]:[]));
  const counts=Object.fromEntries(Object.keys(types).map(k=>[k,0])) as Record<keyof typeof types,number>;
  const byDay = new Map<string, AgendaEntry[]>();
  for (const event of events) {
    if(!matches(event,selection))continue;
    const matchesList = !listFilter || (event.listId || "none") === listFilter;
    if (isInPeriod(event.day)) {
      if (event.kind !== "task" || matchesList) counts[event.kind]++;
      counts.all++;
    }
    if (filter !== "all" && event.kind !== filter) continue;
    if (!matchesList) continue;
    const group = byDay.get(event.day);
    if (group) group.push(event);
    else byDay.set(event.day, [event]);
  }
  const href = (v: string = view, d: string = day, t: string = filter) => "/agenda?" + new URLSearchParams({ vista: v, data: d, tipo: t,...selection,...(v==="programacao"&&span===30?{prazo:"30"}:{}), ...(listFilter && t === "task" ? {lista:listFilter} : {}) });
  const shift = (n: 1 | -1) => view==="programacao"?addDaysISO(day,n*span):view === "ano" ? addMonths(day, 12 * n) : shiftRange(view, day, n).anchor;
  const title = view==="programacao"?[day,calendarRange.to].map(d=>d.split("-").reverse().slice(0,2).join("/")).join(" – "):view === "ano" ? year : rangeLabel(view, day);
  const details = Array.from(byDay).filter(([date]) => isInPeriod(date)).flatMap(([, items]) => items);

  function cell(date: string, mini: boolean, activeMonth: string) {
    const items = byDay.get(date) ?? [];
    const kinds = [...new Set(items.map(event => event.kind))];
    const limit = 2;
    const extra = items.length - limit;

    const stayInView = view === "mes";

    return <Link key={date} aria-description={!mini && items.length ? items.slice(0, limit).map(item => [displayAgendaTime(item), item.name].filter(Boolean).join(" ")).join(" · ") : undefined}
      aria-label={[longDayLabel(date), date === today && "hoje", date === day && "data selecionada",
        items.length + (items.length === 1 ? " compromisso" : " compromissos"), ...kinds.map(kind => types[kind].label)].filter(Boolean).join(" · ")}
      href={href(stayInView ? view : "dia", date)} scroll={stayInView ? false : undefined} aria-current={date === day ? "date" : undefined}
      className={mini ? styles.mini : styles.cell}
      data-outside={date.slice(0, 7) !== activeMonth || undefined}>
      <span className={styles.cellDate}>
        <span className={styles.dateNumber} data-today={date === today || undefined}>{Number(date.slice(8))}</span>
        {items.length > 0 && <span className={styles.cellCount} aria-hidden>{items.length > 99 ? "99+" : items.length}</span>}
      </span>
      {!mini && view==="mes"&&<span className={styles.dots} aria-hidden>{kinds.slice(0,3).map(k=><i key={k} data-kind={k}/>)}</span>}
      {!mini && <span className={styles.cellEvents}>
        {items.slice(0, limit).map(event => {
          const Icon = types[event.kind].icon;
          return <span key={event.kind + event.id} className={styles.event} data-kind={event.kind}
            title={[displayAgendaTime(event), types[event.kind].label, event.name, event.listName, event.status !== event.name && event.status].filter(Boolean).join(" · ")}>
            <span className={styles.eventMeta}><Icon size={14} aria-hidden />{displayAgendaTime(event) || "No dia"}</span>
            <span className={styles.eventName}>{event.name}</span>
          </span>;
        })}
        {extra > 0 && <span className={styles.more}>+{extra} {extra === 1 ? "compromisso" : "compromissos"}</span>}
      </span>}
    </Link>;
  }

  const selected = byDay.get(day) ?? [];
  const times = selected.map(e=>e.time).filter(Boolean).sort();
  const weekdays = weekdayShortNames().map(d => <span key={d} className={styles.weekday}>{d}</span>);
  return <main className={styles.page}>
    <div className={styles.content} data-view={view}>
      <RefreshAgenda googleEnabled={google.status !== "off"} />
      {typeof params.reuniao === "string" && params.reuniao && params.reuniao.length <= 128 && canUseModule(session, "calendar") &&
        <MeetingDetails key={params.reuniao} id={params.reuniao} closeHref={href()} />}
      <PageHeader
        icon={CalendarDays}
        className={styles.hero}
        title="Agenda"
        description={"Reuniões, tarefas e retornos · " + timezone.replaceAll("_", " ")}
        actions={
          <>
            <Link className={styles.manage} href="/settings/modules/calendar">
              <Clock size={16} aria-hidden />
              Horários
            </Link>
            <Link className={styles.manage} href={`/bookings?fecha=${day}&bloquear=1`}>
              <CalendarX size={16} aria-hidden />
              Bloquear horário
            </Link>
            <Link className={canMeet?styles.manage:styles.primaryManage} href={`/bookings?fecha=${day}`}>
              <Video size={16} aria-hidden />
              Gerenciar reuniões
            </Link>
            {canMeet && <NewMeeting/>}
          </>
        }
      />
      {google.status === "error" && (
        <p role="status" className={styles.googleWarning}>
          <GoogleAgendaIcon size={19} />
          Não foi possível carregar os eventos do Google Agenda. A consulta será repetida automaticamente.
        </p>
      )}
      <div className={styles.workspace}>
        <section className={styles.calendar} aria-label="Calendário">
          <header className={styles.toolbar}>
            <div className={styles.period}>
              <Link className={styles.step} aria-label="Período anterior" href={href(view, shift(-1))}><ChevronLeft size={16} /></Link>
              <Link className={styles.step} aria-label="Próximo período" href={href(view, shift(1))}><ChevronRight size={16} /></Link>
              <strong>{title}</strong>
              <Link className={styles.today} href={href(view, today)}>Hoje</Link>
            </div>
            <nav aria-label="Visualização da agenda" className={styles.mode}>{Object.entries(views).map(([key, { label, icon: Icon }]) =>
              <Link key={key} aria-current={key === view ? "page" : undefined} href={href(key)}><Icon size={15} aria-hidden />{label}</Link>)}</nav>
          </header>
          {view==="mes"&&<nav className={styles.quick} aria-label="Tipos de compromisso">
            {visibleTypes.filter(([k])=>["all","meet","google","message","task","charge","social",filter].includes(k)).map(([k,{label,icon:Icon}])=>
              <Link key={k} data-kind={k} aria-current={filter===k?"true":undefined} href={href(view,day,k)} scroll={false}>
                <Icon size={15}/>{label}
              </Link>)}
          </nav>}
          <details className={styles.refine} open={!!listFilter}><summary>Filtros · {types[filter as keyof typeof types].label} {Object.keys(selection).length>0&&" · "+Object.keys(selection).length+" aplicados"}</summary>
          <Filters events={events} selection={selection} base={href()} storageKey={"agenda:"+session.organizationId+":"+session.userId} googleEnabled={google.status !== "off"}/>
          <AgendaFilter value={filter} options={visibleTypes.map(([key,{label}])=>({
            value:key, label:label+" ("+counts[key as keyof typeof types]+")", href:href(view,day,key)
          }))}>
          <nav aria-label="Filtrar agenda" className={styles.metrics}>
            {visibleTypes.map(([key, { label, icon: Icon }]) => <Link key={key} aria-label={label} aria-description={counts[key as keyof typeof types] + " compromissos no período"} href={href(view, day, key)}
              aria-current={key === filter ? "true" : undefined} className={styles.metric} data-kind={key}>
              <span><Icon size={16} aria-hidden />{label}</span><strong>{counts[key as keyof typeof types]}</strong>
            </Link>)}
          </nav>
          </AgendaFilter>
          {showTasks && (filter === "all" || filter === "task") &&
            <ListFilter lists={lists} value={listFilter || ""} view={view} day={day}/>}
          </details>
          {view==="programacao"?<Program ai={canUseModule(session,"agent")} entries={details} today={today} timezone={timezone} />:<>
          <div className={styles.legend}>
            <span>Hoje</span><span>Data selecionada</span>
            {view==="mes"&&<a href="#programacao-dia">Ver dia</a>}<a href="#compromissos">Ver compromissos <ChevronRight size={15} aria-hidden /></a>
          </div>
          {view === "dia" ? <nav aria-label="Dias da semana" className={styles.dayStrip}>
            {datesOf(calendarRange).map((date, i) => {
              const items = byDay.get(date) ?? [];
              const kinds = [...new Set(items.map(item => item.kind))].sort();
              const count = items.length === 1 ? "1 compromisso" : items.length + " compromissos";
              const label = [longDayLabel(date), date === today && "hoje", date === day && "data selecionada", count, ...kinds.map(kind => types[kind].label)].filter(Boolean).join(" · ");
              return <Link key={date} href={href("dia", date)} scroll={false}
                aria-current={date === day ? "date" : undefined} aria-label={label} title={label}
                className={styles.stripDay}>
                <span className={styles.stripWeekday}>{weekdayShortNames()[i]}</span>
                <strong className={styles.stripNumber} data-today={date === today || undefined}>{Number(date.slice(8))}</strong>
                <span className={styles.cellCount} aria-hidden>{items.length > 99 ? "99+" : items.length || "–"}</span>
              </Link>;
            })}
          </nav> : view === "ano" ? <div className={styles.year}>
            {Array.from({ length: 12 }, (_, i) => {
              const activeMonth = year + "-" + String(i + 1).padStart(2, "0"), first = activeMonth + "-01";
              const days = monthWeeks(first).flat();
              const total = days.reduce((count, date) => date.startsWith(activeMonth) ? count + (byDay.get(date)?.length ?? 0) : count, 0);
              return <section key={activeMonth} className={styles.monthCard} data-selected={activeMonth === month || undefined}>
                <Link href={href("mes", first)} className={styles.monthTitle} aria-current={activeMonth === month ? "true" : undefined}>
                  <strong>{new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(first + "T12:00Z"))}</strong>
                  <span>{total} {total === 1 ? "compromisso" : "compromissos"}<ChevronRight size={14} aria-hidden /></span>
                </Link>
                <div className={styles.miniGrid}>{weekdays}{days.map(d => cell(d, true, activeMonth))}</div>
              </section>;
            })}
          </div> : view === "semana" ? (
            <Week dates={datesOf(calendarRange)} day={day} today={today} now={now} timezone={timezone} byDay={byDay} href={href} types={types}/>
          ) : <div className={styles.grid}>{weekdays}{datesOf(calendarRange).map(d => cell(d, false, month))}</div>}
          </>}
        </section>
        {view==="semana"&&<WeekRail day={day} today={today} now={now} byDay={byDay} entries={details} href={href} filter={filter}
          options={visibleTypes.filter(([k])=>["all","meet","google","task","proposal","action",filter].includes(k)||counts[k as keyof typeof types]>0)
            .map(([key,{label}])=>({key,label,count:counts[key as keyof typeof types]}))}/>}
        {view==="mes"&&<aside id="programacao-dia" className={r.rail} aria-label="Programação do dia">
          <div className={r.summary}>
            <small>{today===day?"Hoje":"Dia selecionado"}</small>
            <strong className="first-letter:uppercase">{new Intl.DateTimeFormat("pt-BR",{weekday:"short",day:"numeric",month:"long",timeZone:"UTC"}).format(new Date(day+"T12:00Z"))}</strong>
            <p>{selected.length} {selected.length===1?"compromisso":"compromissos"}{times.length>1?" · "+times[0]+" às "+times.at(-1):""}</p>
            <Link className={r.link} href={href("dia")}>Abrir dia completo <ChevronRight size={15}/></Link>
          </div>
          <div className={r.box}>
            <h3><ListChecks size={18}/> Programação do dia</h3>
            {!selected.length&&<p>Nenhum compromisso nesta data com os filtros atuais.</p>}
            {selected.map(e=>{
              const {label,icon:Icon}=types[e.kind];
              return <a className={r.slot} data-kind={e.kind} key={e.kind+e.id} href={"#"+e.kind+"-"+encodeURIComponent(e.id)}>
                <div className={r.stamp}>{displayAgendaTime(e)||"Dia todo"}<span><Icon size={13}/>{label}</span><ChevronRight size={15}/></div>
                <b>{e.name}</b>{e.status !== e.name && <small>{[e.status,e.owner].filter(Boolean).join(" · ")}</small>}
              </a>;
            })}
            {canUseModule(session,"calendar",true)&&<Link className={r.link} href={"/bookings?fecha="+day}><Video size={16}/> Agendar reunião</Link>}
          </div>
        </aside>}
      </div>
      <AgendaTimeline entries={details} day={day} view={view} dayHref={view !== "dia" ? href("dia") : undefined} />
    </div>
  </main>;
}
