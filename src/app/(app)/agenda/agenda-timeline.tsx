import { RecordChips } from "@/components/record-labels";
import { MeetingDetails } from "@/components/bookings/meeting-history";
import {extraTypes} from "./extra-types";
import {displayAgendaTime,failed,late as overdue,human} from "@/lib/agenda-unified";
import { googleSource } from "./google-source";
import Link from "next/link";
import { Clock, Scale, Dumbbell, Scissors, Stethoscope, PawPrint, CalendarCheck, CheckSquare2, CalendarDays, ChevronDown, ChevronRight, FileText, ListChecks, Mail, Megaphone, Radar, MessageSquare, Receipt, Video } from "lucide-react";
import type { AgendaEntry } from "@/server/agenda/events";
import { longDayLabel, rangeLabel } from "@/lib/time/calendar";
import styles from "./agenda.module.css";
import { CancelMeeting, CancelSend } from "./cancel";

const kinds = {
  ...extraTypes,
  project: { label: "Projetos", icon: ListChecks },
  legal: { label: "Advocacia", icon: Scale },
  barber: { label: "Barbearia", icon: Scissors },
  clinic: { label: "Consulta", icon: Stethoscope },
  petshop: { label: "Pet shop", icon: PawPrint },
  gym: { label: "Turma", icon: Dumbbell },
  task: { label: "Tarefa", icon: CheckSquare2 },
  message: { label: "Mensagem", icon: MessageSquare },
  meet: { label: "Reunião", icon: Video },
  google: googleSource,
  charge: { label: "Cobrança", icon: Receipt },
  action: { label: "Próxima ação", icon: ListChecks },
  proposal: { label: "Validade da proposta", icon: FileText },
  campaign: { label: "Campanha", icon: Megaphone },
  email: { label: "E-mail agendado", icon: Mail },
  prospect: { label: "Retorno de prospecção", icon: Radar },
};
function period(entry: AgendaEntry) {
  if (entry.allDay) return "Dia inteiro";
  if (!entry.time) return "Sem horário";
  const hour = Number(entry.time.split(":")[0]);
  if (hour < 6) return "Madrugada";
  if (hour < 12) return "Manhã";
  if (hour < 18) return "Tarde";
  return "Noite";
}
function Row({ entry: e }: { entry: AgendaEntry }) {
  const { label, icon: Icon } = kinds[e.kind];
  if (e.kind === "google") {
    return <li id={"google-" + e.id} className={styles.timelineRow} data-kind="google">
      <div className={styles.cardMeta}>
        <span className={styles.hour}><Clock size={16} aria-hidden />{displayAgendaTime(e)}</span>
        <span className={styles.status}>Somente leitura</span>
      </div>
      <h4 className={styles.cardTitle}>{e.name}</h4>
      <div className={styles.attributes}>
        <span><Icon size={15} aria-hidden />{label}</span>
        {e.name !== e.status && <span>{e.status}</span>}
        {e.privateEvent && <span>Detalhes ocultos</span>}
      </div>
    </li>;
  }
  const late = failed(e)||overdue(e)||["Atrasada", "Vencida", "Falha no envio"].includes(e.status);
  return <li id={e.kind + "-" + e.id} className={styles.timelineRow} data-kind={e.kind}>
    <div className={styles.cardMeta}>
      <span className={styles.hour}><Clock size={16} aria-hidden />{e.time || "Sem horário"}</span>
      <span className={styles.status} data-done={["Realizada", "Concluída", "Enviada", "Pago", "Paga"].includes(e.status)||undefined} data-late={late || undefined}>{e.status}</span>
    </div>
    <h4 className={styles.cardTitle}>{e.name}</h4>
    <div className={styles.attributes}>
      <span><Icon size={15} aria-hidden />{label}</span>
      {e.agent&&<span>{e.avatar&&/^(?:data:image\/(?:png|jpeg|webp);base64,|\/agent-portraits\/)[a-zA-Z0-9_+./=-]+$/.test(e.avatar)&&<span aria-hidden className="size-6 rounded-full bg-cover bg-center" style={{backgroundImage:"url("+e.avatar+")"}}/>}Agente · {e.agent}</span>}
      {e.owner&&<span>{e.owner}</span>}
      {e.automatic&&<span>Automática</span>}
      {human(e)&&<span>Requer atenção</span>}
      {e.listName && <span>Lista · {e.listName}</span>}
    </div>
    {e.kind==="task" ? <RecordChips kind="task" id={e.id}/> : e.leadId ? <RecordChips kind="lead" id={e.leadId}/> : e.conversation ? <RecordChips kind="conversation" id={e.conversation}/> : null}
    {e.description && <p className={styles.description}>{e.description}</p>}
    <div className={styles.actions}>
        {e.recordHref && <Link href={e.recordHref}>{e.recordLabel}</Link>}
        {e.kind==="task" && <Link href={"/tarefas?tarefa="+encodeURIComponent(e.id)}>Abrir tarefa</Link>}
        {e.leadId && <Link href={"/pipeline?oferta="+encodeURIComponent(e.leadId)}>Abrir negociação</Link>}
        {e.conversation && <Link href={"/inbox?conversation="+encodeURIComponent(e.conversation)}>Abrir conversa</Link>}
        {e.link && /^https?:\/\//i.test(e.link) && <a target="_blank" rel="noreferrer" href={e.link}>{e.kind==="charge"?"Abrir cobrança":"Entrar na reunião"}</a>}
        {e.kind==="meet" && <MeetingDetails id={e.id}/>}
        {e.kind==="meet" && e.canCancel && !e.readOnly && <CancelMeeting id={e.id} title={e.name}/>}
        {e.kind==="message" && e.canCancel && <CancelSend id={e.id}/>}
    </div>
  </li>;
}
const titles = {
  programacao:"Programação",
  semana: "Compromissos da semana",
  mes: "Compromissos do mês",
  ano: "Compromissos do ano",
};

function groupEntries(entries: AgendaEntry[], keyFor: (entry: AgendaEntry) => string) {
  const groups = new Map<string, AgendaEntry[]>();
  for (const entry of entries) {
    const key = keyFor(entry);
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  return groups;
}

function countLabel(count: number) {
  return count + (count === 1 ? " compromisso" : " compromissos");
}

function TimelineGroups({ entries, day, byDate }: { entries: AgendaEntry[]; day: string; byDate: boolean }) {
  return Array.from(groupEntries(entries, byDate ? entry => entry.day : period), ([key, items]) => (
    <div key={key} className={styles.timelineGroup} data-selected={byDate && key === day || undefined}>
      <h3 className={styles.groupTitle}><span>{byDate ? longDayLabel(key) : key}</span>
        <small aria-label={countLabel(items.length)}>{items.length}</small>
        {byDate && key === day && <small>Data selecionada</small>}</h3>
      <ol className={styles.timelineRows}>{items.map(entry => <Row key={entry.kind + entry.id} entry={entry} />)}</ol>
    </div>
  ));
}

export function AgendaTimeline({ entries, day, view, dayHref }: {
  entries: AgendaEntry[]; day: string; view: "dia" | "semana" | "mes" | "ano" | "programacao"; dayHref?: string;
}) {
  const months = view === "ano" ? groupEntries(entries, entry => entry.day.slice(0, 7)) : null;
  const selectedMonth = day.slice(0, 7);
  const openMonth = months?.has(selectedMonth) ? selectedMonth : months?.keys().next().value;

  return <section id="compromissos" tabIndex={-1} aria-label="Detalhes da agenda" className={styles.timeline}>
    <header className={styles.timelineHeader}>
      <div className="flex min-w-0 items-center gap-3">
        <CalendarDays size={19} aria-hidden className="shrink-0 text-brand-text" />
        <h2 className="text-base font-bold tracking-tight first-letter:uppercase">
          {view === "dia" ? longDayLabel(day) : titles[view]}
        </h2>
        <span className="wp-count" aria-label={countLabel(entries.length)}>{entries.length}</span>
      </div>
      {dayHref && <Link className={styles.openDay} href={dayHref} aria-label={"Abrir dia completo · " + longDayLabel(day)}>
        Abrir dia completo<ChevronRight size={15} aria-hidden />
      </Link>}
    </header>
    {!entries.length && <p className={styles.timelineEmpty}><CalendarCheck size={19} className="shrink-0 text-brand-text" aria-hidden />Nenhum compromisso neste período com os filtros selecionados.</p>}
    {months ? Array.from(months, ([month, items]) => (
      <details key={month + ":" + openMonth} className={styles.timelineMonth} open={month === openMonth}>
        <summary>
          <strong>{rangeLabel("mes", month + "-01")}</strong>
          <span>{countLabel(items.length)}<ChevronDown size={14} aria-hidden /></span>
        </summary>
        <div className={styles.monthEntries}><TimelineGroups entries={items} day={day} byDate /></div>
      </details>
    )) : <TimelineGroups entries={entries} day={day} byDate={view !== "dia"} />}
  </section>;
}
