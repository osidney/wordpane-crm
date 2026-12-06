import styles from "./day.module.css";
import Link from "next/link";
import { CalendarDays, ChevronRight, CircleDollarSign, ClipboardList, ListChecks, Phone, Video } from "lucide-react";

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
export function PeriodNav({ horizon }: { horizon: number }) {
  return (
    <nav aria-label="Período do Meu dia" className={styles.periods}>
      {[0, 7, 30].map((days) => (
        <Link
          key={days}
          href={days ? "/meu-dia?dias=" + days : "/meu-dia"}
          aria-current={days === horizon ? "page" : undefined}
          className={
            "rounded-lg px-3 py-1.5 text-sm font-medium " +
            (days === horizon
              ? "bg-brand-tint text-brand-ink"
              : "text-text-2 hover:bg-accent")
          }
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
  "Reunião da equipe": { icon: Video, tone: "meeting" },
  "Cobrança da equipe": { icon: CircleDollarSign, tone: "billing" },
};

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
  for (const item of [...items].sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      a.time.localeCompare(b.time) ||
      a.title.localeCompare(b.title, "pt-BR"),
  )) {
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
            <h3>
              {day === today ? "Hoje · " : ""}
              {dayLabel(day, true)}
            </h3>
            {agenda && (
              <Link href={"/agenda?vista=dia&data=" + day}>
                Abrir na agenda
              </Link>
            )}
          </header>
          <ul className={styles.timeline}>
            {rows.map((r) => {
              const { icon: Icon, tone } = activityTypes[r.kind as keyof typeof activityTypes] ?? { icon: Phone, tone: "other" };
              return <li key={r.kind + r.id} id={"item-" + r.id}>
                <Link className={styles.entry} href={r.href} data-tone={tone}>
                  <span className={styles.time}>{r.time || "Dia todo"}</span>
                  <div className={styles.details}>
                    <span className={styles.kind}><Icon size={13} aria-hidden />{r.kind}</span>
                    {r.overdue && (
                      <span className={styles.late}>
                        {r.kind === "Cobrança da equipe"
                          ? "Vencida"
                          : "Atrasada"}
                      </span>
                    )}
                    <strong>{r.title}</strong>
                    <p>{r.detail}</p>
                  </div>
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
