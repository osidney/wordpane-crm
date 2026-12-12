import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./metric.module.css";

export type MetricTone = "brand" | "blue" | "teal" | "violet" | "amber" | "danger";

export function MetricGrid({ children }: { children: ReactNode }) {
  return <div className={styles.grid}>{children}</div>;
}

/** Informação estática. Para métricas interativas, mantenha o link ou botão como raiz. */
export function Metric({ label, value, icon: Icon, tone, children }: {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  tone?: MetricTone;
  children?: ReactNode;
}) {
  return (
    <div className={`wp-metric ${styles.metric}`} data-tone={tone}>
      <span className={styles.icon}><Icon size={21} aria-hidden /></span>
      <div className={styles.text}>
        <span>{label}</span>
        <strong>{value}</strong>
        {children}
      </div>
    </div>
  );
}
