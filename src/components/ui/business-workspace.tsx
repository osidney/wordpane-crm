import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import styles from "./business-workspace.module.css";

export function BusinessWorkspace({ children }: { children: ReactNode }) {
  return <main className={styles.workspace} data-business-workspace>{children}</main>;
}

export function BusinessNavigation({ label, children }: { label: string; children: ReactNode }) {
  return <nav className={styles.navigation} aria-label={label}>{children}</nav>;
}

export function BusinessSection({
  title,
  children,
  id,
  actions,
}: {
  title: ReactNode;
  children: ReactNode;
  id?: string;
  actions?: ReactNode;
}) {
  return (
    <section className={styles.section} id={id}>
      <div className={styles.sectionHeading}>
        <h2>{title}</h2>
        {actions}
      </div>
      <div className={styles.sectionContent}>{children}</div>
    </section>
  );
}

export function BusinessMetric({
  label,
  value,
  icon: Icon,
  attention = false,
}: {
  label: string;
  value: number | string;
  icon: LucideIcon;
  attention?: boolean;
}) {
  return (
    <div className={styles.metric} data-attention={attention || undefined}>
      <span className={styles.metricIcon}><Icon size={18} aria-hidden /></span>
      <dl>
        <dt>{label}</dt>
        <dd>{value}</dd>
      </dl>
    </div>
  );
}
