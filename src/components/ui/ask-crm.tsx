"use client";
import { createRoot } from "react-dom/client";
import {
  CircleCheck,
  Info,
  TriangleAlert,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import {
  ConfirmActionDialog,
  type ConfirmationTone,
} from "./confirm-action-dialog";

const icons = {
  warning: TriangleAlert,
  danger: Trash2,
  info: Info,
  success: CircleCheck,
};
type Question = {
  title: string;
  message: string;
  confirmLabel: string;
  tone: ConfirmationTone;
  cancelLabel?: string;
  subject?: string;
  subjectIcon?: LucideIcon;
};
let open = false;

// A separate root keeps confirmations outside the triggering form or dialog.
export function askCrm({
  title,
  message,
  confirmLabel,
  tone,
  cancelLabel = "Cancelar",
  subject,
  subjectIcon: Subject,
}: Question): Promise<boolean> {
  if (open || typeof document === "undefined") return Promise.resolve(false);
  open = true;
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const location = window.location.href;
  return new Promise((resolve) => {
    let closed = false;
    function cancel() {
      finish(false);
    }
    function finish(approved: boolean) {
      if (closed) return;
      closed = true;
      window.removeEventListener("popstate", cancel);
      window.removeEventListener("pagehide", cancel);
      root.unmount();
      container.remove();
      open = false;
      resolve(approved && location === window.location.href);
    }
    window.addEventListener("popstate", cancel);
    window.addEventListener("pagehide", cancel);
    root.render(
      <ConfirmActionDialog
        title={title}
        icon={icons[tone]}
        tone={tone}
        confirmVariant={
          tone === "danger" || tone === "warning" ? "destructive" : "default"
        }
        cancelLabel={cancelLabel}
        confirmLabel={confirmLabel}
        onClose={cancel}
        onConfirm={() => finish(true)}
        subject={
          subject && (
            <>
              {Subject && <Subject size={18} aria-hidden />}
              {subject}
            </>
          )
        }
      >
        <div className="whitespace-pre-line">{message}</div>
      </ConfirmActionDialog>,
    );
  });
}
