import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import styles from "./business-workspace.module.css";

export function BusinessWorkspace({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={styles.scroll} role="region" aria-label="Conteúdo do módulo" tabIndex={0}>
      <div className={cn(styles.workspace, className)} data-business-workspace>{children}</div>
    </div>
  );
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
    <section className={styles.section} id={id} data-business-section>
      <div className={styles.sectionHeading} data-business-heading>
        <h2>{title}</h2>
        {actions}
      </div>
      <div className={styles.sectionContent}>{children}</div>
    </section>
  );
}

export function BusinessSummary({ children, as: Tag = "div" }: { children: ReactNode; as?: "div" | "ul" }) {
  return <Tag className={styles.summary} data-business-summary>{children}</Tag>;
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
