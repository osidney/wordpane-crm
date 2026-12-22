"use client";
import { useState } from "react";
import { fields } from "@/lib/agenda-unified";
export function Saved({ storageKey }: { storageKey: string }) {
  const [message, set] = useState("");
  function handle(save: boolean) {
    try {
      const params = new URLSearchParams(location.search);
      const keys = [...fields, "tipo", "lista", "vista", "prazo"];
      if (save) {
        const data = new FormData(
          document.querySelector<HTMLFormElement>("#agenda-filter")!,
        );
        const prefs = new URLSearchParams();
        for (const key of keys) {
          const value = data.get(key) ?? params.get(key);
          if (value) prefs.set(key, String(value));
        }
        localStorage.setItem(storageKey, prefs.toString());
        set("Filtros salvos neste navegador.");
        return;
      }
      const stored = localStorage.getItem(storageKey);
      if (stored === null) {
        set("Nenhum filtro salvo neste navegador.");
        return;
      }
      const prefs = new URLSearchParams(stored);
      for (const key of keys) {
        params.delete(key);
        const value = prefs.get(key);
        if (value) params.set(key, value);
      }
      location.assign("/agenda?" + params);
    } catch {
      set("Não foi possível acessar as preferências.");
    }
  }
  return (
    <>
      <button type="button" onClick={() => handle(true)}>
        Salvar filtros
      </button>
      <button type="button" onClick={() => handle(false)}>
        Restaurar
      </button>
      <span role="status">{message}</span>
    </>
  );
}

import { analyzeSchedule } from "@/server/agenda/brief";
export function Brief({ counts }: { counts: number[] }) {
  const [busy, setBusy] = useState(false),
    [answer, setAnswer] = useState("");
  return (
    <>
      <button
        className="wp-btn wp-btn-secondary"
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            setAnswer(await analyzeSchedule(counts));
          } catch {
            setAnswer("Não foi possível consultar a IA.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Analisando…" : "Analisar indicadores com IA"}
      </button>
      <span aria-live="polite">{answer}</span>
    </>
  );
}
