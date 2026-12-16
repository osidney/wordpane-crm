"use client";
import { useEffect, useState } from "react";

export function useDraftGuard(snapshot: string) {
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
    mayLeave: () => !dirty || window.confirm("Há alterações não salvas. Descartar as alterações e voltar à lista?"),
    saved: () => markSaved(snapshot),
  };
}
