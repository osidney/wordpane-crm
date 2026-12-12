import { DayList } from "./plan-body";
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
  return (
    <DayList id={id} icon={<Icon size={19} aria-hidden />} title={title} empty={empty} limit={limit ?? rows.length}>
      {rows.map((row, index) => (
        <li key={row.id}>
          <Link href={row.href} onClick={row.onOpen} className={styles.row}>
            {row.time ? <span className={styles.stamp}>{row.time}</span> :
              <DayAvatar name={row.title} index={index} />}
            <span className={styles.copy}>
              <b>{row.title}</b>
              <small>{row.detail}</small>
            </span>
            {row.overdue && <span className={styles.late}>{row.overdue}</span>}
            <ChevronRight size={15} aria-hidden />
          </Link>
        </li>
      ))}
    </DayList>
  );
}

export function DayAvatar({ name, index }: { name: string; index: number }) {
  return (
    <span aria-hidden className={styles.avatar} data-tone={index % 5}>
      {name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("").toUpperCase()}
    </span>
  );
}
