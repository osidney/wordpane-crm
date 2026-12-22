"use client";
import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";

export type Pilot = {
  sip?: boolean;
  destination: string;
  transferEnd: string;
  revision: number;
  specialists: { id: string; name: string; role: string }[];
  state?: string;
  at?: string;
  lastSpecialist?: string;
  lastRevision?: number;
} | null;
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
  const [specialist, select] = useState("");
  const [staff, setStaff] = useState(false);
  const [checks, setChecks] = useState<{
    voice: boolean;
    profile: boolean;
    line: boolean;
    transfer: boolean;
    ready: boolean;
  }>();
  const [error, setError] = useState("");
  async function diagnose() {
    if (!pilot || !specialist || busy) return;
    wait(true);
    check(false);
    setStaff(false);
    setChecks(undefined);
    setError("");
    try {
      const r = await fetch("/api/settings/agent-calls/pilot?check=1", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, specialist, revision: pilot.revision }),
      });
      const data = await r.json();
      if (r.ok) setChecks(data);
      else
        setError(
          data.error?.message || "Não foi possível verificar a conexão.",
        );
    } catch {
      setError("Não foi possível consultar o diagnóstico.");
    } finally {
      wait(false);
    }
  }
  const lock = useRef(false);
  async function dial() {
    if (
      !confirmed ||
      !pilot ||
      !specialist ||
      !staff ||
      !checks?.ready ||
      lock.current
    )
      return;
    lock.current = true;
    wait(true);
    try {
      const response = await fetch("/api/settings/agent-calls/pilot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id,
          specialist,
          revision: pilot.revision,
          teamReady: true,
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
    <details className="min-w-0 rounded-xl border bg-subtle p-3 [overflow-wrap:anywhere]">
      <summary className="cursor-pointer font-semibold">
        Ligação de teste ·{" "}
        {pilot ? (pilot.sip ? "Tronco SIP" : "Twilio") : "Desabilitada"}
      </summary>
      {!pilot ? (
        <p className="mt-2">
          Para homologar, autorize esta conexão, o número de origem, o destino
          de teste e o telefone da equipe no servidor. Nenhuma chamada será
          iniciada.
        </p>
      ) : (
        <div className="mt-3 grid min-w-0 grid-cols-1 gap-3">
          <p>
            Destino autorizado <strong>{pilot.destination}</strong>. O agente de
            voz e a transferência para uma pessoa seguem a configuração do
            ElevenLabs.
          </p>
          {pilot.state && (
            <p>
              Último teste ·{" "}
              {pilot.lastSpecialist && (
                <>
                  {pilot.lastSpecialist} · v{pilot.lastRevision} ·{" "}
                </>
              )}
              {pilot.at && new Date(pilot.at).toLocaleString("pt-BR")} ·{" "}
              {states[pilot.state]}
            </p>
          )}
          <label className="grid min-w-0 gap-1 font-semibold">
            Especialista responsável · equipe v{pilot.revision}
            <select
              className="h-10 w-full min-w-0 truncate rounded-xl border bg-background px-3 font-normal"
              disabled={busy || !!message}
              value={specialist}
              onChange={(e) => {
                select(e.target.value);
                setChecks(undefined);
                setStaff(false);
                check(false);
                setError("");
              }}
            >
              <option value="">Selecione um especialista</option>
              {pilot.specialists.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} · {a.role}
                </option>
              ))}
            </select>
          </label>
          <p>
            {pilot.specialists.length
              ? "O vínculo vale para esta tentativa. As instruções do CRM ficam no CRM."
              : "É preciso publicar a central com um especialista ativo, disponível hoje e autorizado a responder por voz."}
          </p>
          <div className="flex justify-end">
            <Button
              className="h-auto min-h-9 max-w-full whitespace-normal max-sm:w-full"
              type="button"
              variant="outline"
              disabled={!specialist || busy || !!message}
              onClick={diagnose}
            >
              Verificar antes de ligar
            </Button>
          </div>
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
          {checks && (
            <div
              role="status"
              className="grid min-w-0 grid-cols-1 gap-2 rounded-xl border bg-background p-3"
            >
              <strong>
                {checks.ready
                  ? "Configuração verificada"
                  : "Discagem bloqueada"}
              </strong>
              {(
                [
                  ["voice", "Agente e voz"],
                  ["profile", "Instruções do especialista publicado"],
                  ["line", pilot.sip ? "Origem SIP" : "Origem Twilio"],
                  ["transfer", "Transferência para final " + pilot.transferEnd],
                ] as const
              ).map(([key, label]) => (
                <p
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t pt-2"
                >
                  <span>{label}</span>
                  <span
                    className={
                      checks[key]
                        ? "text-xs font-semibold text-brand-text"
                        : "text-xs font-semibold text-destructive"
                    }
                  >
                    {checks[key] ? "Confirmado" : "Não confirmado"}
                  </span>
                </p>
              ))}
              {!checks.ready && (
                <p>
                  O texto de sistema no ElevenLabs deve conter, nesta ordem, o
                  nome na primeira linha, a função na segunda e as instruções
                  publicadas a partir da terceira, sem texto adicional. Confira
                  o acesso de leitura da chave e a regra de transferência{" "}
                  {pilot.sip ? "SIP" : "Twilio"}
                  por provedor, com um único telefone fixo autorizado e sem
                  ramal.
                </p>
              )}
            </div>
          )}
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={staff}
              disabled={!checks?.ready || busy || !!message}
              onChange={(e) => setStaff(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0"
            />
            Confirmei a disponibilidade da equipe de teste e combinei um retorno
            se a transferência falhar. A verificação técnica não garante
            atendimento.
          </label>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={confirmed}
              disabled={!checks?.ready || busy || !!message}
              onChange={(e) => check(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0"
            />
            Tenho autorização para ligar para este número de teste e aceito os
            custos da chamada e o processamento da transcrição.
          </label>
          <div className="flex justify-end">
            <Button
              className="h-auto min-h-9 max-w-full whitespace-normal max-sm:w-full"
              disabled={
                !confirmed || !staff || !checks?.ready || busy || !!message
              }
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
