import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";

type Item = {
  id: string;
  title: string;
  detail: string;
  href: string;
  onOpen?: () => void;
  time?: string;
  overdue?: string;
};

export function Section({
  id,
  empty = "Nenhuma notificação no momento.",
  title,
  icon: Icon,
  rows,
}: {
  id?: string;
  empty?: string;
  title: string;
  icon: LucideIcon;
  rows: Item[];
}) {
  const active = rows.length > 0;
  return (
    <section
      id={id}
      aria-label={title}
      className="min-w-0 scroll-mt-4 overflow-hidden rounded-2xl border bg-card crm-card"
    >
      <h2 className="flex items-center gap-3 px-4 py-4 crm-panel-heading text-base font-semibold tracking-tight sm:px-5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-text">
          <Icon size={17} aria-hidden />
        </span>
        {title}
        <span
          className={`ml-auto rounded-full px-2 py-0.5 text-xs tabular-nums ${active ? "bg-brand-tint text-brand-text" : "text-text-3"}`}
        >
          {rows.length}
        </span>
      </h2>
      {!active && (
        <p className="border-t px-4 py-4 text-sm text-text-2 sm:px-5">
          {empty}
        </p>
      )}
      {active && (
        <ul className="divide-y border-t">
          {rows.map((row) => (
            <li key={row.id}>
              <Link
                href={row.href}
                onClick={row.onOpen}
                className="flex items-center gap-3 px-4 py-3 hover:bg-accent focus-visible:bg-accent"
              >
                {row.time && (
                  <span className="self-start rounded-md bg-brand-tint px-2 py-1 text-base font-semibold tabular-nums text-brand-text">
                    {row.time}
                  </span>
                )}
                <div className="min-w-0 flex-1 break-words">
                  <p className="font-semibold leading-snug">{row.title}</p>
                  <p className="mt-1 text-sm text-text-2">{row.detail}</p>
                  {row.overdue && (
                    <p className="mt-1 text-xs font-semibold text-danger-text">
                      {row.overdue}
                    </p>
                  )}
                </div>
                <ChevronRight
                  size={16}
                  aria-hidden
                  className="shrink-0 text-text-3"
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
