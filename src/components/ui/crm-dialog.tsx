"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import pop from "./confirmation.module.css";
import styles from "./crm-dialog.module.css";

export function useModalDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const opener = document.activeElement;
    element.showModal();
    element
      .querySelector<HTMLElement>("[data-dialog-autofocus]")
      ?.focus({ preventScroll: true });
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected)
        opener.focus({ preventScroll: true });
    };
  }, []);
  return dialog;
}

export function CrmDialog({
  title,
  description,
  confirmation,
  subject,
  icon: Icon,
  onClose,
  busy = false,
  compact = false,
  stable = false,
  wide = false,
  closeLabel = "Fechar janela",
  children,
  footer,
}: {
  title: string;
  description?: string;
  confirmation?: "warning" | "danger" | "success" | "info";
  subject?: ReactNode;
  icon: LucideIcon;
  onClose: () => void;
  busy?: boolean;
  compact?: boolean;
  stable?: boolean;
  wide?: boolean;
  closeLabel?: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const dialog = useModalDialog();

  if (confirmation)
    return (
      <dialog
        ref={dialog}
        className={pop.popup}
        data-tone={confirmation}
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        aria-busy={busy}
        onCancel={(e) => {
          if (e.target !== e.currentTarget) return;
          e.preventDefault();
          e.stopPropagation();
          if (!busy) onClose();
        }}
        onClick={(e) => {
          if (!busy && e.target === e.currentTarget) onClose();
        }}
      >
        <div className={pop.shell}>
          <div className={pop.body}>
            <div className={pop.top}>
              <span className={pop.badge}>
                <Icon size={24} strokeWidth={1.8} aria-hidden />
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-8 rounded-full"
                aria-label={closeLabel}
                disabled={busy}
                onClick={() => onClose()}
              >
                <X size={17} />
              </Button>
            </div>
            <h2 id={titleId}>{title}</h2>
            <div id={descriptionId} className={pop.copy}>
              {children}
              {(subject || description) && (
                <div className={pop.subject}>{subject || description}</div>
              )}
            </div>
          </div>
          {footer && <footer>{footer}</footer>}
        </div>
      </dialog>
    );
  return (
    <dialog
      ref={dialog}
      className={cn(
        styles.dialog,
        compact && styles.compact,
        wide && styles.wide,
      )}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        if (event.target !== event.currentTarget) return;
        event.preventDefault();
        event.stopPropagation();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (!busy && event.target === event.currentTarget) onClose();
      }}
    >
      <div className={cn(styles.shell, stable && styles.stable)}>
        <header
          className={cn(styles.header, "crm-brand-band crm-light-heading")}
        >
          <span className={cn(styles.icon, "crm-band-icon")} aria-hidden>
            <Icon size={19} strokeWidth={1.8} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-base font-bold tracking-tight">
              {title}
            </h2>
            {description && (
              <p
                id={descriptionId}
                className="break-words text-xs crm-band-muted"
              >
                {description}
              </p>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="crm-band-button size-8 shrink-0 rounded-full"
            aria-label={closeLabel}
            disabled={busy}
            onClick={onClose}
          >
            <X size={16} />
          </Button>
        </header>
        <div className={styles.body}>{children}</div>
        {footer && <footer className={styles.footer}>{footer}</footer>}
      </div>
    </dialog>
  );
}
