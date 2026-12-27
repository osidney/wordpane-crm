import { ChevronRight } from "lucide-react";
import Link from "next/link";
import type { AppointmentState } from "@/server/vertical-scheduling/service";
import type { AppointmentStatus } from "@/server/aesthetics/service";

type State = AppointmentState | AppointmentStatus;

export function VisitStatus({ state, label }: { state: State; label: string }) {
  const tone = state === "no_show" ? "bg-red-50 text-red-800 dark:bg-red-900/30 dark:text-red-200"
    : state === "arrived" ? "bg-amber-100 text-amber-900 dark:bg-amber-900/30 dark:text-amber-200"
    : state === "booked" || state === "agendada" ? "bg-blue-50 text-blue-800 dark:bg-blue-900/30 dark:text-blue-200"
    : state === "cancelled" || state === "cancelada" ? "bg-subtle text-text-2"
    : "bg-brand-tint text-brand-text";
  return <span className={"rounded-lg px-2 py-1 text-xs font-semibold " + tone}>{label}</span>;
}

export function VisitRow({ href, starts, date, customer, details, state, label, selected }: {
  href: string; starts: Date | string; date: Intl.DateTimeFormat; customer: string;
  details: string; state: State; label: string; selected?: boolean;
}) {
  const instant = new Date(starts);
  const parts = date.formatToParts(instant);
  const get = (name: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === name)?.value;
  return <li>
    <Link href={href} aria-current={selected || undefined} prefetch={false}
      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl py-3 aria-current:bg-brand-tint">
      <time dateTime={instant.toISOString()} aria-label={date.format(instant)}
        className="grid min-w-14 gap-0.5 rounded-xl bg-subtle px-2 py-1.5 text-center tabular-nums">
        <strong className="text-sm">{get("hour")}:{get("minute")}</strong>
        <span className="text-xs text-text-2">{get("day")}/{get("month")}/{get("year")}</span>
      </time>
      <span className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="min-w-0 flex-[1_1_12rem]">
          <strong className="block text-sm">{customer}</strong>
          <span className="block text-xs text-text-2">{details}</span>
        </span>
        <VisitStatus state={state} label={label}/>
      </span>
      <ChevronRight size={15} aria-hidden className="text-text-2"/>
    </Link>
  </li>;
}
