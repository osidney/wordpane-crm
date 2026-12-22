"use client";

import { useRef, type ReactNode } from "react";
import { LoaderCircle, type LucideIcon } from "lucide-react";
import { Button } from "./button";
import { CrmDialog } from "./crm-dialog";

export type ConfirmationTone = "warning" | "danger" | "success" | "info";
type Props = {
  title: string;
  icon: LucideIcon;
  confirmLabel: string;
  pendingLabel?: string;
  cancelLabel?: string;
  confirmVariant?: "default" | "destructive";
  tone?: ConfirmationTone;
  subject?: ReactNode;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  children: ReactNode;
};

export function ConfirmActionDialog({
  title,
  icon: Icon,
  confirmLabel,
  pendingLabel = "Aguarde…",
  cancelLabel = "Voltar",
  confirmVariant = "destructive",
  busy = false,
  error,
  onClose,
  onConfirm,
  children,
  tone = confirmVariant === "destructive" ? "danger" : "success",
  subject,
}: Props) {
  const running = useRef(false);
  function close() {
    if (!busy && !running.current) onClose();
  }
  async function accept() {
    if (running.current || busy) return;
    running.current = true;
    try {
      await onConfirm();
    } finally {
      running.current = false;
    }
  }
  return (
    <CrmDialog
      title={title}
      icon={Icon}
      confirmation={tone}
      subject={subject}
      busy={busy}
      onClose={close}
      footer={
        <>
          {cancelLabel && (
            <Button
              type="button"
              variant="outline"
              data-dialog-autofocus
              disabled={busy}
              onClick={close}
            >
              {cancelLabel}
            </Button>
          )}
          <Button
            type="button"
            variant={confirmVariant}
            data-dialog-autofocus={cancelLabel ? undefined : true}
            disabled={busy}
            onClick={accept}
          >
            {busy && (
              <LoaderCircle aria-hidden className="animate-spin" size={16} />
            )}
            {busy ? pendingLabel : confirmLabel}
          </Button>
        </>
      }
    >
      {children}
      {error && (
        <p
          role="alert"
          className="mt-3 rounded-xl bg-danger-tint p-3 text-sm text-danger-text"
        >
          {error}
        </p>
      )}
    </CrmDialog>
  );
}
