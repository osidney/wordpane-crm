import type { LucideIcon } from "lucide-react";
import styles from "./customization.module.css";

export function CustomizationHeading({ icon: Icon, title, description }: {
  icon: LucideIcon;
  title: string;
  description?: string;
}) {
  return (
    <header className={styles.heading}>
      <span className={styles.icon}><Icon size={18} aria-hidden /></span>
      <div className="min-w-0">
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
    </header>
  );
}
