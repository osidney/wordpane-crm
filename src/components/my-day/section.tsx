import Link from "next/link";
import styles from "./day.module.css";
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
  limit,
}: {
  id?: string;
  empty?: string;
  title: string;
  icon: LucideIcon;
  rows: Item[];
  limit?: number;
}) {
  const active = rows.length > 0;
  const visible = limit === undefined ? rows : rows.slice(0, limit);
  const remaining = rows.slice(visible.length);
  return (
    <section
      id={id}
      aria-label={title}
      className={styles.sidePanel}
    >
      <h2 className={styles.sideHeading}>
        <span className={styles.sideIcon}>
          <Icon size={17} aria-hidden />
        </span>
        {title}
        <span
          className={styles.sideCount}
        >
          {rows.length}
        </span>
      </h2>
      {!active && (
        <p className={styles.sideEmpty}>
          {empty}
        </p>
      )}
      {active && <ItemList items={visible} />}
      {remaining.length > 0 && (
        <details className={styles.moreRows}>
          <summary>Ver mais ({remaining.length})</summary>
          <ItemList items={remaining} />
        </details>
      )}
    </section>
  );
}

function ItemList({ items }: { items: Item[] }) {
  return (
    <ul className="divide-y border-t">
      {items.map((row) => (
        <li key={row.id}>
          <Link
            href={row.href}
            onClick={row.onOpen}
            className={styles.sideEntry}
          >
            {row.time && (
              <span className={styles.sideTime}>
                {row.time}
              </span>
            )}
            <div className="min-w-0 flex-1 break-words">
              <p className={styles.sideTitle}>{row.title}</p>
              <p className={styles.sideDetail}>{row.detail}</p>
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
  );
}
