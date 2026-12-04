import Link from "next/link";
import { CalendarDays, ChevronRight } from "lucide-react";

export type PlannedItem = {
  id: string;
  kind: string;
  title: string;
  detail: string;
  day: string;
  time: string;
  href: string;
};
export function PeriodNav({ horizon }: { horizon: number }) {
  return (
    <nav
      aria-label="Período do Meu dia"
      className="flex w-fit max-w-full flex-wrap gap-1 rounded-xl border bg-card p-1"
    >
      {[0, 7, 30].map((days) => (
        <Link
          key={days}
          href={days ? "/meu-dia?dias=" + days : "/meu-dia"}
          aria-current={days === horizon ? "page" : undefined}
          className={
            "rounded-lg px-3 py-2 text-sm font-medium " +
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
function dayLabel(day: string, full = false) {
  return new Intl.DateTimeFormat("pt-BR", {
    ...(full ? { weekday: "long" as const } : {}),
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(day + "T12:00:00Z"));
}
export function Planning({
  items,
  from,
  to,
  agenda,
}: {
  items: PlannedItem[];
  from: string;
  to: string;
  agenda: boolean;
}) {
  const days = new Map<string, PlannedItem[]>();
  for (const item of items.sort(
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
    <section className="grid gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-brand-tint p-5">
        <div>
          <h2 className="text-lg font-semibold">Planejamento</h2>
          <p className="mt-1 text-sm text-text-2">
            {dayLabel(from)} a {dayLabel(to)}
          </p>
        </div>
        <span className="rounded-full bg-card px-3 py-1 text-sm font-medium">
          {items.length === 1
            ? "1 compromisso"
            : items.length + " compromissos"}
        </span>
      </header>
      {days.size === 0 && (
        <p className="rounded-2xl border p-5 text-sm text-text-2">
          Nenhum compromisso previsto para este período.
        </p>
      )}
      {[...days].map(([day, rows]) => (
        <section
          key={day}
          className="overflow-hidden rounded-2xl border bg-card"
        >
          <header className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
            <CalendarDays size={18} className="text-brand-ink" />
            <h3 className="font-semibold first-letter:uppercase">
              {dayLabel(day, true)}
            </h3>
            {agenda && (
              <Link
                className="ml-auto text-sm text-brand-ink"
                href={"/agenda?vista=dia&data=" + day}
              >
                Abrir dia na agenda
              </Link>
            )}
          </header>
          <ul className="divide-y">
            {rows.map((r) => (
              <li key={r.kind + r.id}>
                <Link
                  href={r.href}
                  className="flex items-center gap-3 px-4 py-3 hover:bg-accent"
                >
                  <span className="w-16 shrink-0 text-sm font-semibold tabular-nums">
                    {r.time || "Dia todo"}
                  </span>
                  <div className="min-w-0 flex-1 break-words">
                    <span className="text-xs font-medium text-brand-ink">
                      {r.kind}
                    </span>
                    <p className="font-semibold">{r.title}</p>
                    <p className="text-sm text-text-2">{r.detail}</p>
                  </div>
                  <ChevronRight size={16} className="shrink-0 text-text-3" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </section>
  );
}
