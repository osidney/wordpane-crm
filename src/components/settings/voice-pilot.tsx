"use client";
import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";

export type Pilot = { destination: string; state?: string; at?: string } | null;
const states: Record<string, string> = {
  pending: "Solicitação registrada. Confira o provedor antes de repetir.",
  unknown:
    "Sem confirmação. Confira o histórico do ElevenLabs antes de repetir.",
  accepted: "Discagem aceita pelo provedor. Aguardando o evento pós-chamada.",
  received: "Evento pós-chamada recebido.",
  rejected:
    "Discagem recusada. Confira a chave, o número e o agente no ElevenLabs.",
};
export function PilotPanel({ id, pilot }: { id: string; pilot?: Pilot }) {
  const [confirmed, check] = useState(false),
    [message, report] = useState(""),
    [busy, wait] = useState(false);
  const lock = useRef(false);
  async function dial() {
    if (!confirmed || !pilot || lock.current) return;
    lock.current = true;
    wait(true);
    try {
      const response = await fetch("/api/settings/agent-calls/pilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          attempt: crypto.randomUUID(),
          confirmed: true,
          destination: pilot.destination,
        }),
      });
      const data = await response.json();
      report(
        (response.ok ? states[data.state] : data.error?.message) ||
          states.unknown!,
      );
    } catch {
      report(states.unknown!);
    } finally {
      wait(false);
      check(false);
    }
  }
  return (
    <details className="rounded-xl border p-3">
      <summary className="cursor-pointer font-semibold">
        Ligação de teste · {pilot ? "Twilio" : "Desabilitada"}
      </summary>
      {!pilot ? (
        <p className="mt-2">
          Para homologar, autorize esta conexão, o número de origem e um destino
          de teste no servidor. Nenhuma chamada será iniciada.
        </p>
      ) : (
        <div className="mt-3 grid gap-3">
          <p>
            Destino autorizado <strong>{pilot.destination}</strong>. O agente de
            voz e a transferência para uma pessoa seguem a configuração do
            ElevenLabs.
          </p>
          {pilot.state && (
            <p>
              Último teste ·{" "}
              {pilot.at && new Date(pilot.at).toLocaleString("pt-BR")} ·{" "}
              {states[pilot.state]}
            </p>
          )}
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={busy || !!message}
              onChange={(e) => check(e.target.checked)}
              className="mt-1"
            />
            Tenho autorização para ligar para este número de teste e aceito os
            custos da chamada e o processamento da transcrição.
          </label>
          <div>
            <Button
              disabled={!confirmed || busy || !!message}
              type="button"
              onClick={dial}
            >
              {busy ? "Solicitando…" : "Ligar para o número de teste"}
            </Button>
          </div>
          {message && (
            <p role="status">
              {message} Atualize a página para consultar o estado.
            </p>
          )}
        </div>
      )}
    </details>
  );
}
