import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Card, CardTitle } from "@/components/ui/card";
import styles from "./agenda-panel.module.css";

export function AgendaPanel({ icon: Icon, title, action, children, id }: {
  icon: LucideIcon;
  title: string;
  action?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <Card className={styles.panel} id={id} tabIndex={id ? -1 : undefined}>
      <div className={styles.heading}>
        <CardTitle className={styles.title}>
          <span><Icon size={17} aria-hidden /></span>{title}
        </CardTitle>
        {action}
      </div>
      {children}
    </Card>
  );
}

export function AgendaLayout({ children, side, expanded = false }: {
  children: ReactNode;
  side: ReactNode;
  expanded?: boolean;
}) {
  return (
    <div className={styles.layout} data-expanded={expanded}>
      <div className={styles.stack} hidden={expanded}>{children}</div>
      <aside className={styles.stack}>{side}</aside>
    </div>
  );
}
