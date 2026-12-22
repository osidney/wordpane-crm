import { ChevronDown, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import styles from "./section-picker.module.css";

type Option<T> = { value: T; label: string; icon: LucideIcon };

/** Mantém os atalhos no desktop e o mesmo conjunto de opções em painéis estreitos. */
export function SectionPicker<T extends string | number>({
  label, options, value, onChange, children, mobileOnly = false,
}: {
  mobileOnly?: boolean;
  label: string;
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  children: ReactNode;
}) {
  const active = options.find(item => item.value === value);
  if (!active) return children;
  return <div className={styles.picker} data-mobile-only={mobileOnly || undefined}>
    <label className={styles.compact}>
      <active.icon size={17} aria-hidden />
      <span>
        <small>{label}</small>
        <strong aria-hidden>{active.label}</strong>
        <select aria-label={label} value={value} onChange={event => {
          const next = options[event.currentTarget.selectedIndex];
          if (next) onChange(next.value);
        }}>
          {options.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
        </select>
      </span>
      <ChevronDown size={16} aria-hidden />
    </label>
    <div className={styles.full}>{children}</div>
  </div>;
}
