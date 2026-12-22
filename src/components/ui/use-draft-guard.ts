"use client";
import { Video } from "lucide-react";
import { askCrm } from "@/components/ui/ask-crm";
import { useEffect, useState } from "react";

export function useDraftGuard(snapshot: string, subject?: string) {
  const [saved, markSaved] = useState(snapshot);
  const dirty = saved !== snapshot;
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  return {
    dirty,
    mayLeave: async () =>
      !dirty ||
      (await askCrm({
        title: "Descartar alterações?",
        message:
          "Se voltar à lista agora, você perderá as alterações não salvas.",
        confirmLabel: "Descartar e voltar",
        tone: "warning",
        cancelLabel: "Continuar editando",
        subject,
        subjectIcon: Video,
      })),
    saved: () => markSaved(snapshot),
  };
}
