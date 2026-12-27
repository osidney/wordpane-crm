import { addDaysISO, dayIsoInTz, zonedWallClockToUtc } from "@/lib/time/slots";
import { time, taskAssignees, type Task } from "../model";
import type { Entry } from "../timeline";

export { levels as priorities } from "@/lib/task-workspace";

export function activeColumn(
  columns: { id: string }[],
  grouped: Map<string, Entry[]>,
  preferred?: string,
) {
  return columns.find((column) => column.id === preferred)?.id
    ?? columns.find((column) => grouped.get(column.id)?.length)?.id
    ?? columns[0]?.id;
}

export function quadrant(entry: Entry, today: string) {
  const important = (entry.task?.priority ?? 0) >= 2;
  const urgent = entry.day !== "" && entry.day <= today;
  return (important ? 0 : 2) + (urgent ? 0 : 1);
}
export function interval(e: Entry, tz: string) {
  const start = e.task?.startAt
    ? dayIsoInTz(new Date(e.task.startAt), tz)
    : e.day;
  return { start, end: e.day || start };
}
export function calendarDays(day: string, scale: "month" | "week" | "day") {
  if (scale === "day") return [day];
  const anchor = scale === "month" ? day.slice(0, 7) + "-01" : day;
  const offset = new Date(anchor).getUTCDay();
  const days = new Date(
    Date.UTC(+anchor.slice(0, 4), +anchor.slice(5, 7), 0),
  ).getUTCDate();
  return Array.from(
    { length: scale === "week" ? 7 : 7 * Math.ceil((offset + days) / 7) },
    (_, i) => addDaysISO(anchor, i - offset),
  );
}
export function delta(a: string, b: string) {
  return (Date.parse(b) - Date.parse(a)) / 86400000;
}
export function moveDates(
  task: Task,
  day: string,
  tz: string,
  edge: "start" | "end" | "move" = "move",
): Partial<Task> | null {
  const start = task.startAt,
    end = task.dueAt;
  const clock = (
    target: string,
    iso: string | null | undefined,
    fallback: string,
  ) => {
    const hour = iso ? time(iso, tz) : fallback;
    const next = zonedWallClockToUtc(target, hour, tz);
    return next &&
      dayIsoInTz(next, tz) === target &&
      time(next.toISOString(), tz) === hour
      ? next.toISOString()
      : undefined;
  };
  const from = (iso: string) => dayIsoInTz(new Date(iso), tz);
  const distance = start && end ? delta(from(start), from(end)) : 0;
  const nextStart =
    edge === "end"
      ? start
      : edge === "start" || start
        ? clock(
            edge === "start" ? day : addDaysISO(day, -distance),
            start,
            "09:00",
          )
        : null;
  const nextEnd = edge === "start" ? end : clock(day, end, "18:00");
  if (
    (start && !nextStart) ||
    (edge === "start" && !nextStart) ||
    (edge !== "start" && !nextEnd)
  )
    return null;
  if (nextStart && nextEnd && Date.parse(nextStart) > Date.parse(nextEnd))
    return null;
  return { startAt: nextStart ?? null, dueAt: nextEnd ?? null };
}

// Só comparamos intervalos explícitos das tarefas acessíveis. Um prazo isolado não reserva tempo.
export function conflicts(tasks: Task[]) {
  const ranges = tasks
    .flatMap((t) =>
      t.status !== "done" && t.startAt && t.dueAt
        ? [{ task: t, from: Date.parse(t.startAt), until: Date.parse(t.dueAt) }]
        : [],
    )
    .filter((x) => x.from < x.until)
    .sort((a, b) => a.from - b.from);
  const busy = new Map<string, { until: number; id: string }>();
  const result = new Set<string>();
  for (const { task, from, until } of ranges) {
    for (const id of new Set(taskAssignees(task))) {
      const other = busy.get(id);
      if (other && other.until > from) {
        result.add(task.id);
        result.add(other.id);
      }
      if (!other || until > other.until) busy.set(id, { until, id: task.id });
    }
  }
  return result;
}
