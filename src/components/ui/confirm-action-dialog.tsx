"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Button } from "./button";
import { CrmDialog } from "./crm-dialog";

type Props = {
  title: string;
  icon: LucideIcon;
  confirmLabel: string;
  pendingLabel?: string;
  cancelLabel?: string;
  confirmVariant?: "default" | "destructive";
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  children: ReactNode;
};

export function ConfirmActionDialog({
  title, icon, confirmLabel, pendingLabel = "Aguarde…", cancelLabel = "Voltar",
  confirmVariant = "destructive", busy = false, error, onClose, onConfirm, children,
}: Props) {
  return (
    <CrmDialog
      title={title}
      icon={icon}
      compact
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="outline" data-dialog-autofocus disabled={busy} onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button type="button" variant={confirmVariant} disabled={busy} onClick={() => void onConfirm()}>
            {busy ? pendingLabel : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="break-words rounded-xl border bg-subtle px-3.5 py-3 text-sm leading-relaxed text-text-2">
        {children}
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg border border-danger-soft bg-danger-tint px-3 py-2 text-sm text-danger-text">{error}</p>}
    </CrmDialog>
  );
}
