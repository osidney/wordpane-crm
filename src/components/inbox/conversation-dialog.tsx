"use client";

import { X, type LucideIcon } from "lucide-react";
import { useId, type ComponentPropsWithRef, type ReactNode } from "react";
import panel from "@/components/customer-panel.module.css";

type Props = Pick<ComponentPropsWithRef<"dialog">, "ref" | "children" | "onClose" | "onCancel"> & {
  title: string;
  subtitle?: string;
  icon: LucideIcon;
  size?: "wide" | "agenda";
  closeDisabled?: boolean;
  footer?: ReactNode;
};

export function ConversationDialog({
  ref,
  title,
  subtitle,
  icon: Icon,
  size,
  closeDisabled,
  footer,
  children,
  onClose,
  onCancel,
}: Props) {
  const heading = useId();
  const width = size === "agenda" ? "w-[min(94vw,42rem)]"
    : size === "wide" ? "w-[min(94vw,40rem)]" : "w-[min(94vw,33rem)]";

  return (
    <dialog
      ref={ref}
      aria-labelledby={heading}
      onClose={onClose}
      onCancel={onCancel}
      className={`m-auto max-h-[88dvh] ${width} overflow-hidden rounded-2xl border border-border bg-background p-0 text-foreground shadow-xl open:flex open:flex-col backdrop:bg-black/40`}
    >
      <header className={`${panel.header} crm-brand-band crm-light-heading`}>
        <div className="flex min-w-0 items-center gap-3">
          <span className={`${panel.headingIcon} crm-band-icon`}><Icon size={18} aria-hidden /></span>
          <div className="min-w-0">
            <h2 id={heading} className={panel.heading}>{title}</h2>
            {subtitle && <p className="break-words text-sm crm-band-muted">{subtitle}</p>}
          </div>
        </div>
        <button
          type="button"
          aria-label="Fechar"
          className={`${panel.close} crm-band-button`}
          disabled={closeDisabled}
          onClick={event => event.currentTarget.closest("dialog")?.close()}
        >
          <X size={17} aria-hidden />
        </button>
      </header>
      <div className="mb-1 mr-1 min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain [scrollbar-gutter:stable]">
        {children}
      </div>
      {footer}
    </dialog>
  );
}
