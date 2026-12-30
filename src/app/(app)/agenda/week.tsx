import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Clock, Video, type LucideIcon } from "lucide-react";
import { addMonths, longDayLabel, monthWeeks, rangeLabel, tzOffsetLabel, weekdayShortNames } from "@/lib/time/calendar";
import type { AgendaEntry } from "@/server/agenda/events";
import { displayAgendaTime } from "@/lib/agenda-unified";
import { GoogleAgendaIcon } from "./google-source";
import styles from "./week.module.css";

type WeekProps = {
  dates: string[];
  day: string;
  today: string;
  now: Date;
  timezone: string;
  byDay: Map<string, AgendaEntry[]>;
  href: (view?: string, date?: string, type?: string) => string;
  types: Record<AgendaEntry["kind"], { icon: LucideIcon | typeof GoogleAgendaIcon; label: string }>;
};

const target = (event: AgendaEntry) => "#" + event.kind + "-" + encodeURIComponent(event.id);
const hourOf = (event: AgendaEntry) => event.time ? Number(event.time.slice(0, 2)) : -1;

export function Week({dates, day, today, now, timezone, byDay, href, types}: WeekProps) {
  const labels = weekdayShortNames();
  const entries = dates.map(d => byDay.get(d) ?? []);
  const slots = new Map<string, AgendaEntry[]>();
  let start = 8, end = 18, untimed = false;
  const outside: AgendaEntry[] = [];
  for (const events of entries) {
    for (const entry of events) {
      const h = hourOf(entry);
      if (h === -1) untimed = true;
      else { start = Math.min(start, h); end = Math.max(end, h); }
      if (h !== -1 && (h < 8 || h > 18)) outside.push(entry);
      const key = entry.day + "/" + h;
      const group = slots.get(key) ?? [];
      group.push(entry);
      slots.set(key, group);
    }
  }
  const hours = Array.from({length: end - start + 1}, (_, i) => start + i);
  if (untimed) hours.unshift(-1);
  const wallTime = new Intl.DateTimeFormat("pt-BR", {timeZone:timezone, hourCycle:"h23", hour:"2-digit", minute:"2-digit"}).format(now);
  const current = dates.includes(today) ? Number(wallTime.slice(0,2)) : -2;
  const active = byDay.get(day) ?? [];
  function appointment(event: AgendaEntry) {
    const { icon: Icon, label } = types[event.kind];
    const detail = [event.customer, event.listName, event.owner, label].find(s => s && s !== event.name);
    const time = displayAgendaTime(event);
    const title = [time, label, event.name, detail !== label && detail, event.status !== event.name && event.status].filter(Boolean).join(" · ");
    return <a className={styles.entry} key={event.kind + event.id} data-kind={event.kind}
      href={target(event)} title={title} aria-label={title}>
      <span><Icon size={13} aria-hidden/>{time || label}</span>
      <strong>{event.name}</strong>
      <small>{detail}</small>
    </a>;
  }
  return <div className={styles.week}>
    <div className={styles.days}>
      <span className={styles.zone}>{tzOffsetLabel(timezone,new Date(day+"T12:00Z"))}</span>
      {dates.map((date, i) => {
        const items = entries[i]!;
        const name = [longDayLabel(date), date === today && "hoje", date === day && "data selecionada",
          items.length + (items.length === 1 ? " compromisso" : " compromissos"), ...new Set(items.map(e=>types[e.kind].label))].filter(Boolean).join(" · ");
        return <Link key={date} href={href("semana", date)} scroll={false} aria-label={name} title={name}
          aria-current={date === day ? "date" : undefined} data-today={date === today || undefined}>
          {labels[i]}<strong>{Number(date.slice(8))}</strong>{items.length > 0 && <i/>}
        </Link>;
      })}
    </div>
    {!!outside.length && <a className={styles.outside} href={"#grade-hora-"+hourOf(outside[0]!)}>
      <Clock size={15} aria-hidden/>
      {outside.length === 1 ? "1 compromisso fora da faixa das 8h às 18h" : outside.length+" compromissos fora da faixa das 8h às 18h"}
      <strong>Ver às {outside[0]!.time}<ArrowRight size={15} aria-hidden/></strong>
    </a>}
    <div className={styles.hours}>
      {hours.map(h => <div className={styles.hour} key={h} id={"grade-hora-"+h}>
        <span className={styles.time}>{h<0 ? "Dia todo" : String(h).padStart(2,"0")+":00"}
          {h===current && <b aria-label={"Agora, "+wallTime}>{wallTime}</b>}
        </span>
        {dates.map(date => {
          const events = slots.get(date+"/"+h) ?? [];
          return <div key={date} className={styles.slot} data-picked={date===day||undefined} data-now={h===current&&date===today||undefined}>
            {events.slice(0,3).map(appointment)}
            {events.length>3 && <a href={target(events[3]!)} className={styles.extra}>
              +{events.length-3} {events.length===4?"compromisso":"compromissos"}
            </a>}
          </div>;
        })}
      </div>)}
    </div>
    <div className={styles.mobile}>
      {active.length ? active.map(appointment) : <p>Nenhum compromisso em {longDayLabel(day)}.</p>}
    </div>
  </div>;
}

export function WeekRail({day, today, href, byDay, entries, filter, options, now}: Pick<WeekProps, "day"|"today"|"byDay"|"href"|"now"> & {
  entries: AgendaEntry[];
  filter: string;
  options: { key:string; label:string; count:number }[];
}) {
  const meeting = entries.find(event => event.kind==="meet" && event.canCancel && !event.isTest && (event.instant ?? 0)>=now.getTime());
  const dates = monthWeeks(day).flat();
  return <aside className={styles.rail} aria-label="Visão da semana">
    <div className={styles.card}>
      <nav className={styles.mini} aria-label="Navegar por data">
        <header>
          <strong>{rangeLabel("mes",day)}</strong>
          <Link href={href("semana",addMonths(day,-1))} aria-label="Mês anterior" scroll={false}><ChevronLeft size={16}/></Link>
          <Link href={href("semana",addMonths(day,1))} aria-label="Próximo mês" scroll={false}><ChevronRight size={16}/></Link>
        </header>
        <div>
          {weekdayShortNames().map(d=><small key={d}>{d.slice(0,1)}</small>)}
          {dates.map(d=><Link key={d} scroll={false} href={href("semana",d)}
            data-outside={d.slice(0,7)!==day.slice(0,7)||undefined}
            data-today={d===today||undefined} aria-current={d===day?"date":undefined}
            aria-label={longDayLabel(d)}>
            {Number(d.slice(8))}{!!byDay.get(d)?.length&&<i/>}
          </Link>)}
        </div>
      </nav>
      <nav aria-label="Tipos de compromisso" className={styles.types}>
        <h3>Tipos de compromisso</h3>
        {options.map(({key,label,count})=><Link key={key} href={href("semana",day,key)}
          scroll={false} data-kind={key} aria-current={filter===key?"true":undefined}>
          {key === "google" ? <GoogleAgendaIcon size={15} /> : <i/>}{label}<span>{count}</span>
        </Link>)}
      </nav>
    </div>
    {meeting && <section className={styles.card}>
      <h3><Video size={18} aria-hidden/> Próxima reunião</h3>
      <strong>{meeting.name}</strong>
      {meeting.customer && meeting.customer !== meeting.name && <p>{meeting.customer}</p>}
      <p><Clock size={14}/> {meeting.day===today?"Hoje":longDayLabel(meeting.day)} às {meeting.time}</p>
      {meeting.channel && <p><Video size={14}/>{meeting.channel}</p>}
      <a className={styles.more} href={target(meeting)}>Ver detalhes <ArrowRight size={15}/></a>
    </section>}
  </aside>;
}
