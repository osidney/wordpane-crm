"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X, type LucideIcon } from "lucide-react";
import { Button } from "./button";
import styles from "./crm-dialog.module.css";

export function useModalDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, []);
  return dialog;
}

export function CrmDialog({
  title,
  description,
  icon: Icon,
  onClose,
  busy = false,
  children,
  footer,
}: {
  title: string;
  description?: string;
  icon: LucideIcon;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const dialog = useModalDialog();

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (!busy && event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.shell}>
        <header className={styles.header}>
          <span className={styles.icon} aria-hidden><Icon size={19} strokeWidth={1.8} /></span>
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-base font-semibold tracking-tight">{title}</h2>
            {description && <p id={descriptionId} className="break-words text-xs text-text-2">{description}</p>}
          </div>
          <Button variant="outline" size="icon" className="size-8 shrink-0 rounded-full" aria-label="Fechar janela" disabled={busy} onClick={onClose}>
            <X size={16} />
          </Button>
        </header>
        <div className={styles.body}>{children}</div>
        {footer && <footer className={styles.footer}>{footer}</footer>}
      </div>
    </dialog>
  );
}
