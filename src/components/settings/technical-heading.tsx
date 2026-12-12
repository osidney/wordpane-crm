import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import styles from "./technical-settings.module.css";

export function TechnicalHero({ icon: Icon, title, description, actions }: {
  icon: LucideIcon;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <header className={`${styles.hero} crm-brand-band crm-light-heading`}>
      <div className={styles.heroContent}>
        <span className={`${styles.heroIcon} crm-band-icon`}><Icon size={22} aria-hidden /></span>
        <div className="min-w-0">
          <h1 className={styles.heroTitle}>{title}</h1>
          <p className={`${styles.heroDescription} crm-band-muted`}>{description}</p>
        </div>
      </div>
      {actions && <div className="crm-band-actions flex min-w-0 flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function TechnicalHeading({ icon: Icon, title, description, actions }: {
  icon: LucideIcon;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className={styles.sectionHeading}>
      <span className={styles.sectionIcon}><Icon size={17} aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <h2>{title}</h2>
        {description && <p>{description}</p>}
      </div>
      {actions}
    </header>
  );
}
