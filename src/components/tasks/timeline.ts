import type { Commitment, Task } from "./model";

export type Entry = {
  key: string;
  title: string;
  detail: string;
  day: string;
  iso: string | null;
  kind: "task" | Commitment["kind"];
  done: boolean;
  allDay: boolean;
  task?: Task;
  href?: string;
};

export const pendingTask = (entry: Entry) => !!entry.task && !entry.done;

export type Family = {
  key: string;
  title: string;
  root?: Entry;
  children: Entry[];
  total: number;
  completed: number;
};

// The first matching deadline places the entire family. A filtered parent
// is context only and must never be counted as another result.
export function timeline(rows: Entry[], accessible: Task[], history: boolean, dayOf: (row: Entry) => string) {
  const progress = new Map<string, { total: number; completed: number }>();
  for (const t of accessible) {
    if (!t.parentId || !t.parentTitle) continue;
    const count = progress.get(t.parentId) ?? { total: 0, completed: 0 };
    count.total++;
    if (t.status === "done") count.completed++;
    progress.set(t.parentId, count);
  }
  const timestamp = (e: Entry) => history && e.task
    ? -Date.parse(e.task.completedAt || e.task.updatedAt)
    : e.iso ? Date.parse(e.iso) : Number.POSITIVE_INFINITY;
  const ordered = [...rows].sort((a,b) =>
    timestamp(a) - timestamp(b) || a.title.localeCompare(b.title,"pt-BR") || a.key.localeCompare(b.key));
  const days = new Map<string, Family[]>();
  const families = new Map<string, Family>();
  for (const e of ordered) {
    const parent = e.task?.parentTitle ? e.task.parentId : null;
    const key = parent || e.key;
    let family = families.get(key);
    if (!family) {
      const counts = progress.get(key);
      family = { key, title: parent ? e.task!.parentTitle! : e.title, children: [],
        total: counts?.total ?? 0, completed: counts?.completed ?? 0 };
      families.set(key, family);
      const day = dayOf(e);
      const group = days.get(day) ?? [];
      group.push(family);
      days.set(day, group);
    }
    if (parent) family.children.push(e);
    else family.root = e;
  }
  return days;
}

/** Mantém as famílias na ordem cronológica, inclusive quando só há subtarefas visíveis. */
export function routineGroups(groups: Map<string, Family[]>, today: string) {
  const result = new Map<string, Family[]>();
  for (const [date, families] of groups) {
    const title = !date ? "Sem prazo" : date < today ? "Atrasadas" : date === today ? "Hoje" : "Próximos dias";
    if (!result.has(title)) result.set(title, []);
    result.get(title)!.push(...families);
  }
  return result;
}
