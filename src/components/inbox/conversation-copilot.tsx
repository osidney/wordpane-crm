"use client";

import { MessageCircle, RotateCcw, Sparkles } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { chatTool } from "./chat-layout";
import { ConversationDialog } from "./conversation-dialog";
import { PopupChoice } from "./popup-choice";

const modes = [
  { label: "Responder", icon: MessageCircle },
  { label: "Retomar conversa", icon: RotateCcw },
];
type Mode = "reply" | "follow-up";
type Suggestion = { draft: string; revision: string };
type CopilotResponse = Partial<Suggestion> & { error?: { message?: string } };

export function ConversationCopilot({ conversationId, disabled, hasDraft, onApply }: {
  conversationId: string;
  disabled?: boolean;
  hasDraft: boolean;
  onApply: (draft: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const request = useRef<AbortController | null>(null);
  const [mode, setMode] = useState<Mode>("reply");
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<"generate" | "validate" | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  function reset(nextMode: Mode) {
    request.current?.abort();
    request.current = null;
    setPending(null);
    setSuggestion(null);
    setError("");
    setMode(nextMode);
  }

  async function run(action: "generate" | "validate") {
    if (request.current || (action === "validate" && !suggestion?.draft.trim())) return;
    const current = new AbortController();
    request.current = current;
    setPending(action);
    setError("");
    if (action === "generate") setSuggestion(null);
    try {
      const response = await fetch(`/api/conversations/${encodeURIComponent(conversationId)}/copilot`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(action === "validate"
          ? { action, mode, revision: suggestion?.revision }
          : { action, mode }),
        signal: current.signal,
      });
      const data: CopilotResponse | null = await response.json().catch(() => null);
      if (current.signal.aborted) return;
      if (!response.ok) {
        if (response.status === 404 || response.status === 409) setSuggestion(null);
        setError(data?.error?.message ?? "Não foi possível concluir. Tente novamente.");
        return;
      }
      if (action === "validate" && suggestion) {
        onApply(suggestion.draft.trim());
        dialog.current?.close();
      } else if (data?.draft && data.revision) {
        setSuggestion({ draft: data.draft, revision: data.revision });
      } else {
        setError("Nenhuma sugestão foi retornada. Tente novamente.");
      }
    } catch {
      if (!current.signal.aborted) setError("Não foi possível conectar ao servidor. Tente novamente.");
    } finally {
      if (request.current === current) {
        request.current = null;
        setPending(null);
      }
    }
  }

  return <>
    <button
      type="button"
      title="Copiloto de atendimento"
      aria-label="Copiloto de atendimento"
      aria-haspopup="dialog"
      className={chatTool}
      disabled={disabled}
      onClick={() => dialog.current?.showModal()}
    >
      <Sparkles size={18} strokeWidth={1.7} aria-hidden />
    </button>
    <ConversationDialog ref={dialog} title="Copiloto de atendimento" icon={Sparkles}
      onClose={() => reset("reply")} footer={
      <footer className="flex flex-wrap justify-end gap-2 border-t px-4 py-3">
        <Button type="button" variant="outline" disabled={Boolean(pending)} onClick={() => void run("generate")}>
          {pending === "generate" ? "Gerando…" : suggestion ? "Gerar novamente" : "Gerar sugestão"}
        </Button>
        {suggestion && <Button type="button" disabled={Boolean(pending) || !suggestion.draft.trim()}
          onClick={() => void run("validate")}>
          {pending === "validate" ? "Verificando…" : hasDraft ? "Acrescentar ao rascunho" : "Usar na resposta"}
        </Button>}
      </footer>
    }>
      <div className="space-y-4 p-4">
        <PopupChoice label="Tipo de sugestão" options={modes}
          value={mode === "reply" ? "Responder" : "Retomar conversa"}
          onChange={label => reset(label === "Responder" ? "reply" : "follow-up")}
          disabled={Boolean(pending)} />
        <p className="text-sm text-text-3">
          {mode === "reply" ? "Prepare uma resposta ao pedido mais recente do cliente."
            : "Prepare uma retomada quando a última mensagem tiver sido da equipe."}
        </p>
        {suggestion && <label className="block space-y-1.5 text-sm font-medium">
          Sugestão para revisar
          <textarea
            value={suggestion.draft}
            onChange={event => setSuggestion({ ...suggestion, draft: event.target.value })}
            disabled={Boolean(pending)}
            rows={6}
            maxLength={900}
            className="w-full rounded-xl border bg-card p-3 text-sm font-normal focus-visible:outline focus-visible:outline-ring"
          />
        </label>}
        {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
      </div>
    </ConversationDialog>
  </>;
}
