"use client";
import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { brl } from "@/lib/proposals";
import s from "./proposals.module.css";
export function Accept({ token, total }: { token: string; total: number }) {
  const [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(false),
    [accepted, setAccepted] = useState(false),
    [error, setError] = useState("");
  async function submit() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/p/" + token + "/aceitar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: true }),
      });
      if (!res.ok)
        throw new Error(
          (await res.json()).error?.message || "Tente novamente.",
        );
      setAccepted(true);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Não foi possível registrar o aceite.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (accepted)
    return (
      <p role="status">
        <CheckCircle2 size={18} /> Proposta aceita. O link de pagamento será
        enviado pelo WhatsApp.
      </p>
    );
  return (
    <div className={s.stack}>
      {confirm ? (
        <>
          <p>
            Confirmar a contratação por <strong>{brl(total)}</strong>? O aceite
            autoriza a emissão da cobrança.
          </p>
          <div className={s.actions}>
            <button className={s.primary} onClick={submit} disabled={busy}>
              {busy ? "Registrando…" : "Confirmar aceite"}
            </button>
            <button
              className={s.secondary}
              disabled={busy}
              onClick={() => setConfirm(false)}
            >
              Voltar
            </button>
          </div>
        </>
      ) : (
        <button className={s.primary} onClick={() => setConfirm(true)}>
          Aceitar proposta
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
