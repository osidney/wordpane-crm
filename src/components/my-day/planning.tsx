import styles from "./day.module.css";
import Link from "next/link";
import { dayHref } from "@/lib/my-day";
import { ArrowUpRight, CalendarDays, ChevronRight, CircleDollarSign, ClipboardList, FileText, ListChecks, Mail, Megaphone, Phone, ScanSearch, Video } from "lucide-react";

export type PlannedItem = {
  id: string;
  kind: string;
  overdue?: boolean;
  title: string;
  detail: string;
  day: string;
  time: string;
  href: string;
};
export function PeriodNav({ horizon, team = false }: { horizon: number; team?: boolean }) {
  return (
    <nav aria-label="Período do Meu dia" className={styles.periods}>
      {[0, 7, 30].map((days) => (
        <Link
          key={days}
          href={dayHref(days, team)}
          aria-current={days === horizon ? "page" : undefined}
        >
          {days ? "Próximos " + days + " dias" : "Hoje"}
        </Link>
      ))}
    </nav>
  );
}
export function dayLabel(day: string, full = false) {
  return new Intl.DateTimeFormat("pt-BR", {
    ...(full ? { weekday: "long" as const } : {}),
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(day + "T12:00:00Z"));
}
const activityTypes = {
  "Minha ação": { icon: ListChecks, tone: "action" },
  "Minha tarefa": { icon: ClipboardList, tone: "task" },
  "Ação da equipe": { icon: ListChecks, tone: "action" },
  "Tarefa da equipe": { icon: ClipboardList, tone: "task" },
  "Minha reunião": { icon: Video, tone: "meeting" },
  "Reunião da equipe": { icon: Video, tone: "meeting" },
  "Cobrança": { icon: CircleDollarSign, tone: "billing" },
  "Proposta": { icon: FileText, tone: "action" },
  "Campanha": { icon: Megaphone, tone: "other" },
  "E-mail agendado": { icon: Mail, tone: "meeting" },
  "Prospecção": { icon: ScanSearch, tone: "other" },
};

export function sortPlannedItems(items: PlannedItem[]) {
  return [...items].sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      a.time.localeCompare(b.time) ||
      a.title.localeCompare(b.title, "pt-BR"),
  );
}

export function Planning({
  items,
  today,
  agenda,
}: {
  items: PlannedItem[];
  today: string;
  agenda: boolean;
}) {
  const days = new Map<string, PlannedItem[]>();
  for (const item of sortPlannedItems(items)) {
    const group = days.get(item.day);
    if (group) group.push(item);
    else days.set(item.day, [item]);
  }
  return (
    <section className={styles.plan} id="planejamento">
      <header className={styles.planHeader}>
        <h2>
          <span className={styles.planHeaderIcon}><CalendarDays size={17} aria-hidden /></span>
          Planejamento
        </h2>
        <span className={styles.count}>
          {items.length === 1
            ? "1 compromisso"
            : items.length + " compromissos"}
        </span>
      </header>
      {!days.size && (
        <p className={styles.empty}>
          Nenhum compromisso previsto para este período.
        </p>
      )}
      {[...days].map(([day, rows]) => (
        <section key={day} className={styles.dayGroup}>
          <header className={styles.date}>
            <span className={styles.dateNumber} data-today={day === today} aria-hidden>{day.slice(-2)}</span>
            <h3>
              {day === today ? "Hoje · " : ""}
              {dayLabel(day, true)}
            </h3>
            {agenda && (
              <Link href={"/agenda?vista=dia&data=" + day}>
                Agenda <ArrowUpRight size={13} aria-hidden />
              </Link>
            )}
          </header>
          <ul className={styles.timeline}>
            {rows.map((r) => {
              const { icon: Icon, tone } = activityTypes[r.kind as keyof typeof activityTypes] ?? { icon: Phone, tone: "other" };
              return <li key={r.kind + r.id} id={"item-" + r.id}>
                <Link className={styles.entry} href={r.href} data-tone={tone}>
                  <span className={styles.time}>{r.time || "Dia todo"}</span>
                  <span className={styles.entryIcon}><Icon size={17} aria-hidden /></span>
                  <div className={styles.details}>
                    <strong>{r.title}</strong>
                    <p>
                      <span className={styles.kind}>{r.kind}</span>
                      {r.detail && <span className={styles.entryDetail}>{r.detail}</span>}
                    </p>
                  </div>
                  {r.overdue && (
                    <span className={styles.late}>
                      {r.kind === "Cobrança" ? "Vencida" : "Atrasada"}
                    </span>
                  )}
                  <ChevronRight
                    size={15}
                    aria-hidden
                    className="shrink-0 text-text-3"
                  />
                </Link>
              </li>;
            })}
          </ul>
        </section>
      ))}
    </section>
  );
}
