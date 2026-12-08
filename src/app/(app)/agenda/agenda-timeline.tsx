import Link from "next/link";
import { Scale, Dumbbell, Scissors, Stethoscope, PawPrint, CalendarCheck, CheckSquare2, CalendarDays, ChevronDown, ChevronRight, FileText, ListChecks, Mail, Megaphone, Radar, MessageSquare, Receipt, Video } from "lucide-react";
import type { AgendaEntry } from "@/server/agenda/events";
import { longDayLabel, rangeLabel } from "@/lib/time/calendar";
import styles from "./agenda.module.css";
import { CancelMeeting, CancelSend } from "./cancel";

const kinds = {
  project: { label: "Projetos", icon: ListChecks, style: "bg-brand-tint text-brand-text" },
  legal: { label: "Advocacia", icon: Scale, style: "bg-brand-tint text-brand-text" },
  barber: { label: "Barbearia", icon: Scissors, style: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  clinic: { label: "Consulta", icon: Stethoscope, style: "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300" },
  petshop: { label: "Pet shop", icon: PawPrint, style: "bg-orange-500/10 text-orange-700 dark:text-orange-300" },
  gym: { label: "Turma", icon: Dumbbell, style: "bg-teal-500/10 text-teal-700 dark:text-teal-300" },
  task: { label: "Tarefa", icon: CheckSquare2, style: "bg-pink-500/10 text-pink-700 dark:text-pink-300" },
  message: { label: "Mensagem", icon: MessageSquare, style: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  meet: { label: "Reunião", icon: Video, style: "bg-teal-500/10 text-teal-700 dark:text-teal-300" },
  charge: { label: "Cobrança", icon: Receipt, style: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  action: { label: "Próxima ação", icon: ListChecks, style: "bg-violet-500/10 text-violet-700 dark:text-violet-300" },
  proposal: { label: "Validade da proposta", icon: FileText, style: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" },
  campaign: { label: "Campanha", icon: Megaphone, style: "bg-orange-500/10 text-orange-700 dark:text-orange-300" },
  email: { label: "E-mail agendado", icon: Mail, style: "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300" },
  prospect: { label: "Retorno de prospecção", icon: Radar, style: "bg-lime-500/10 text-lime-700 dark:text-lime-300" },
};
function period(entry: AgendaEntry) {
  if (!entry.time) return "Sem horário";
  const hour = Number(entry.time.split(":")[0]);
  if (hour < 6) return "Madrugada";
  if (hour < 12) return "Manhã";
  if (hour < 18) return "Tarde";
  return "Noite";
}
function Row({ entry: e }: { entry: AgendaEntry }) {
  const { label, icon: Icon, style } = kinds[e.kind];
  const late = ["Atrasada", "Vencida", "Falha no envio"].includes(e.status);
  return <li id={e.kind + "-" + e.id} className={styles.timelineRow} data-kind={e.kind}>
    <div className="flex flex-wrap items-center gap-2">
      <span className="rounded-md bg-subtle px-1.5 py-0.5 text-xs font-semibold tabular-nums text-text-2">{e.time || "No dia"}</span>
      <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ${style}`}><Icon size={13} aria-hidden />{label}</span>
    </div>
    <span className={`w-fit self-start rounded-md px-2 py-0.5 text-xs ${late ? "bg-danger-tint text-danger-text" : "bg-subtle text-text-2"}`}>{e.status}</span>
    <div className="col-span-full min-w-0">
      <strong className="block break-words text-base tracking-tight">{e.name}</strong>
      {e.listName && <span className="mt-1 inline-block rounded-md bg-brand-tint px-1.5 py-0.5 text-xs text-brand-text">{e.listName}</span>}
      {e.description && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-text-2">{e.description}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-semibold text-brand-text [&_a:hover]:underline">
        {e.recordHref && <Link href={e.recordHref}>{e.recordLabel}</Link>}
        {e.kind==="task" && <Link href={"/tarefas?tarefa="+encodeURIComponent(e.id)}>Abrir tarefa</Link>}
        {e.leadId && <Link href={"/pipeline?oferta="+encodeURIComponent(e.leadId)}>Abrir oferta</Link>}
        {e.conversation && <Link href={"/inbox?conversation="+encodeURIComponent(e.conversation)}>Abrir conversa</Link>}
        {e.link && /^https?:\/\//i.test(e.link) && <a target="_blank" rel="noreferrer" href={e.link}>{e.kind==="charge"?"Abrir cobrança":"Entrar na reunião"}</a>}
        {e.kind==="meet" && e.canCancel && <CancelMeeting id={e.id} title={e.name}/>}
        {e.kind==="message" && e.canCancel && <CancelSend id={e.id}/>}
      </div>
    </div>
  </li>;
}
const titles = {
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
      <h3 className={styles.groupTitle + " first-letter:uppercase"}>{byDate ? longDayLabel(key) : key}</h3>
      <ol className={styles.timelineRows}>{items.map(entry => <Row key={entry.kind + entry.id} entry={entry} />)}</ol>
    </div>
  ));
}

export function AgendaTimeline({ entries, day, view, dayHref }: {
  entries: AgendaEntry[]; day: string; view: "dia" | "semana" | "mes" | "ano"; dayHref?: string;
}) {
  const months = view === "ano" ? groupEntries(entries, entry => entry.day.slice(0, 7)) : null;
  const selectedMonth = day.slice(0, 7);
  const openMonth = months?.has(selectedMonth) ? selectedMonth : months?.keys().next().value;

  return <section aria-label="Detalhes da agenda" className={styles.timeline}>
    <header className={styles.timelineHeader}>
      <div className="flex min-w-0 items-center gap-3">
        <span className={styles.emblem}><CalendarDays size={20} aria-hidden /></span>
        <div>
          <h2 className="text-lg font-semibold tracking-tight first-letter:uppercase">
            {view === "dia" ? longDayLabel(day) : titles[view]}
          </h2>
          <p className="text-xs text-text-2">{countLabel(entries.length)}</p>
        </div>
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
