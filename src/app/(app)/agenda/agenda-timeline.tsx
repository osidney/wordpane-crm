import Link from "next/link";
import { CalendarCheck, CheckSquare2, CalendarDays, ChevronRight, ListChecks, MessageSquare, Receipt, Video } from "lucide-react";
import type { AgendaEntry } from "@/server/agenda/events";
import { longDayLabel } from "@/lib/time/calendar";
import styles from "./agenda.module.css";
import { CancelMeeting, CancelSend } from "./cancel";

const kinds = {
  task: { label: "Tarefa", icon: CheckSquare2, style: "bg-pink-500/10 text-pink-700 dark:text-pink-300" },
  message: { label: "Mensagem", icon: MessageSquare, style: "bg-sky-500/10 text-sky-700 dark:text-sky-300" },
  meet: { label: "Reunião", icon: Video, style: "bg-teal-500/10 text-teal-700 dark:text-teal-300" },
  charge: { label: "Cobrança", icon: Receipt, style: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  action: { label: "Próxima ação", icon: ListChecks, style: "bg-violet-500/10 text-violet-700 dark:text-violet-300" },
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
export function AgendaTimeline({ entries, day, weekly, dayHref }: {
  entries: AgendaEntry[]; day: string; weekly: boolean; dayHref?: string;
}) {
  const groups = new Map<string, AgendaEntry[]>();
  for (const entry of entries) {
    const key = weekly ? entry.day : period(entry);
    const group = groups.get(key);
    if (group) group.push(entry); else groups.set(key, [entry]);
  }
  return <section aria-label="Detalhes da agenda" className={styles.timeline}>
    <header className={styles.timelineHeader}>
      <div className="flex items-center gap-3">
        <span className={styles.emblem}><CalendarDays size={20} aria-hidden /></span>
        <div><h2 className="text-lg font-semibold tracking-tight first-letter:uppercase">{weekly?"Compromissos da semana":longDayLabel(day)}</h2>
          <p className="text-xs text-text-2">{entries.length} {entries.length===1?"compromisso":"compromissos"}</p></div>
      </div>
      {dayHref && <Link className={styles.openDay} href={dayHref}>Abrir dia completo<ChevronRight size={15} aria-hidden /></Link>}
    </header>
    {!entries.length && <p className={styles.timelineEmpty}><CalendarCheck size={19} className="shrink-0 text-brand-text" aria-hidden />Nenhum compromisso neste período com os filtros selecionados.</p>}
    {Array.from(groups, ([key, items]) => <div key={key} className={styles.timelineGroup}>
      <h3 className={styles.groupTitle + " first-letter:uppercase"}>{weekly?longDayLabel(key):key}</h3>
      <ol className={styles.timelineRows}>{items.map(e=><Row key={e.kind+e.id} entry={e} />)}</ol>
    </div>)}
  </section>;
}
