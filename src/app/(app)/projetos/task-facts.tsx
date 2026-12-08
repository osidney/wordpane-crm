import { CalendarDays, UserRound } from "lucide-react";

export function ProjectTaskFacts({ due, assignees, timezone }: {
  due: Date | string | null;
  assignees: string[];
  timezone: string;
}) {
  const date = due ? new Date(due) : null;
  const validDate = date && Number.isFinite(date.getTime());
  return <div className="flex min-w-0 flex-wrap items-start gap-x-4 gap-y-1 text-xs text-text-2">
    <span className="inline-flex items-center gap-1.5">
      <CalendarDays size={13} className="shrink-0" aria-hidden />
      {validDate ? <time dateTime={date.toISOString()}>
        {date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: timezone })}
      </time> : "Sem prazo"}
    </span>
    <span className="inline-flex min-w-0 items-start gap-1.5">
      <UserRound size={13} className="mt-px shrink-0" aria-hidden />
      <span className="break-words [overflow-wrap:anywhere]">{assignees.join(", ") || "Sem responsável"}</span>
    </span>
  </div>;
}
