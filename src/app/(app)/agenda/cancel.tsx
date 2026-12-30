"use client";

import { CalendarX2, MessageSquareX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";

const actions = {
  meeting: { label: "Cancelar reunião", icon: CalendarX2, back: "Manter reunião" },
  message: { label: "Cancelar envio", icon: MessageSquareX, back: "Manter envio" },
};

function AgendaCancellation({ id, title, kind }: { id: string; title?: string; kind: keyof typeof actions }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { label, icon: Icon, back } = actions[kind];

  async function confirm() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const meeting = kind === "meeting";
      const response = await fetch(meeting ? "/api/bookings/" + encodeURIComponent(id) : "/api/agenda/chat", {
        method: meeting ? "PATCH" : "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(meeting ? { action: "cancel" } : { id }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error?.message || "Não foi possível cancelar. Tente novamente.");
      }
      setOpen(false);
      router.refresh();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível cancelar. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className="h-7 gap-1.5 px-2 text-danger-text"
        onClick={() => { setError(""); setOpen(true); }}
      >
        <Icon size={14} aria-hidden /> {label}
      </Button>
      {open && (
        <ConfirmActionDialog
          title={label + "?"}
          icon={Icon}
          confirmLabel={label}
          pendingLabel="Cancelando…"
          cancelLabel={back}
          busy={busy}
          error={error}
          onClose={() => setOpen(false)}
          onConfirm={confirm}
        >
          {kind === "meeting"
            ? <>A reunião <strong className="text-foreground">“{title}”</strong> será cancelada e sairá da agenda de compromissos ativos.</>
            : "A mensagem será cancelada e não será enviada no horário programado."}
        </ConfirmActionDialog>
      )}
    </>
  );
}

export function CancelSend({ id }: { id: string }) {
  return <AgendaCancellation id={id} kind="message" />;
}

export function CancelMeeting({ id, title }: { id: string; title: string }) {
  return <AgendaCancellation id={id} title={title} kind="meeting" />;
}

export function RefreshAgenda({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < 5_000) return;
      if (document.querySelector('dialog[open], [aria-modal="true"]') ||
          document.activeElement?.matches("#agenda-filter select:focus-visible")) return;
      last = Date.now();
      router.refresh();
    };
    const timer = setInterval(refresh, googleEnabled ? 60_000 : 30_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router, googleEnabled]);
  return null;
}
