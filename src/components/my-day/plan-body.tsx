"use client";

import { Children, type ReactNode, useState } from "react";
import { CalendarClock, ChevronRight, ListChecks } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import styles from "./day.module.css";

export function DayList({ id, title, empty, children, icon, limit = 5, notice }: {
  id?: string;
  icon?: ReactNode;
  notice?: ReactNode;
  limit?: number;
  title: string;
  empty: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const Icon = id === "planejamento" ? CalendarClock : ListChecks;
  const rows = Children.toArray(children);
  return (
    <section className={styles.panel} id={id} aria-label={title}>
      <header className={styles.head}>
        {icon ?? <Icon size={19} aria-hidden />}
        <h2>{title}</h2>
        <span>{rows.length}</span>
        {rows.length > 0 && (
          <button type="button" aria-haspopup="dialog" aria-label={"Ver todos · " + title}
            onClick={() => setOpen(true)}>Ver todos <ChevronRight size={16} aria-hidden /></button>
        )}
      </header>
      {rows.length ? <ul className={styles.rows}>{rows.slice(0, limit)}</ul> : <p className={styles.sideEmpty}>{empty}</p>}
      {!open && notice}
      {open && (
        <CrmDialog title={title} icon={Icon} onClose={() => setOpen(false)}>
          <ul className={styles.allRows}>{rows}</ul>
          {notice}
        </CrmDialog>
      )}
    </section>
  );
}

export function PlanningMetric({ title, kind, children, rows }: {
  title: string;
  kind: string;
  children: ReactNode;
  rows: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" aria-haspopup="dialog" className={`wp-metric ${styles.metric}`} data-kind={kind}
        onClick={() => setOpen(true)}>
        {children}
      </button>
      {open && (
        <CrmDialog title={title} icon={CalendarClock} onClose={() => setOpen(false)}>
          <ul className={styles.allRows}>{rows}</ul>
        </CrmDialog>
      )}
    </>
  );
}
