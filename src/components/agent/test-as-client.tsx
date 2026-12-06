"use client";

import { useState } from "react";
import { FlaskConical } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

const examples = [
  { label: "Atendimento", message: "Meu serviço está fora do ar desde cedo. Como podemos resolver?" },
  { label: "Prospecção", message: "Estou avaliando soluções para minha empresa. O que preciso informar para receber uma indicação?" },
  { label: "Vendas", message: "Quero conhecer os planos disponíveis e entender qual atende melhor meu negócio." },
];

const actionLabels: Record<string, string> = {
  handoff: "Encaminhada para a equipe",
  booking: "Agendamento de teste",
  stage: "Etapa alterada",
};

type Simulation = {
  turns?: { replies: string[]; actions: { type: string }[]; error?: string | null }[];
  error?: { message?: string };
};

export function TestAsClient() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [replies, setReplies] = useState<string[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [feedback, setFeedback] = useState("");

  async function simulate() {
    setBusy(true);
    setReplies([]);
    setActions([]);
    setFeedback("");
    try {
      const response = await fetch("/api/agent/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ turns: [message.trim()] }),
      });
      const data = await response.json() as Simulation;
      if (!response.ok) {
        setFeedback(data.error?.message ?? "Falha na simulação.");
        return;
      }
      const turn = data.turns?.[0];
      setReplies(turn?.replies ?? []);
      setActions((turn?.actions ?? []).flatMap(action => {
        const label = actionLabels[action.type];
        return label ? [label] : [];
      }));
      setFeedback(turn?.error ?? (turn?.replies.length || turn?.actions.length ? "" : "O agente não respondeu."));
    } catch {
      setFeedback("Não foi possível conectar ao simulador.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Button type="button" size="sm" variant="outline" aria-expanded={open} aria-controls="agent-simulation" onClick={() => setOpen(!open)}>
        <FlaskConical size={15} aria-hidden /> Testar como cliente
      </Button>
      {open && (
        <div id="agent-simulation" className="mt-2 space-y-3 rounded-xl border bg-subtle p-3 sm:p-4">
          <p className="text-xs text-text-2">A simulação usa o perfil salvo e roda em uma conversa de teste no CRM.</p>
          <div aria-label="Exemplos de cenário" className="flex flex-wrap gap-2">
            {examples.map(({ label, message }) => (
              <Button key={label} type="button" size="sm" variant="outline" disabled={busy} onClick={() => setMessage(message)}>{label}</Button>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="agent-test-message">Mensagem de teste</Label>
            <Textarea id="agent-test-message" rows={3} maxLength={2000} disabled={busy} value={message} onChange={e => setMessage(e.target.value)} />
          </div>
          <Button type="button" size="sm" disabled={!message.trim() || busy} onClick={() => void simulate()}>
            {busy ? "Testando…" : "Simular com o perfil salvo"}
          </Button>
          <div aria-live="polite" aria-busy={busy} className="space-y-2 text-sm">
            {replies.map((reply, index) => <p key={index} className="whitespace-pre-wrap rounded-lg border bg-card p-3">{reply}</p>)}
            {!!actions.length && (
              <ul aria-label="Ações na simulação" className="flex flex-wrap gap-2">
                {actions.map((action, index) => <li key={index} className="rounded-full border bg-card px-2.5 py-1 text-xs">{action}</li>)}
              </ul>
            )}
            {feedback && <p>{feedback}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
