"use client";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { suggestInstagramRule } from "@/server/instagram/automation-suggestion";
import { suggestionInput } from "@/lib/instagram-suggestion";
import type { InstagramRuleSettings } from "@/lib/instagram-automations";
import type { InstagramStage } from "@/server/instagram/automation-store";

export function InstagramAiSuggestion({
  caption,
  stages,
  onApply,
  disabled,
  link = "",
}: {
  caption: string;
  stages: InstagramStage[];
  onApply: (rule: InstagramRuleSettings) => void;
  disabled?: boolean;
  link?: string;
}) {
  const [url, setUrl] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<{
    caption: string;
    link: string;
    rule: InstagramRuleSettings;
    demo: boolean;
    agentName?: string;
  }>();
  const destination = url ?? link;
  async function generate() {
    const input = suggestionInput.safeParse({ caption, link: destination });
    if (!input.success) {
      setError(
        !caption.trim()
          ? "Preencha a legenda primeiro."
          : caption.trim().length > 10000
            ? "Reduza a legenda para 10 mil caracteres."
            : "Use um link HTTPS sem usuário ou senha.",
      );
      return;
    }
    setBusy(true);
    setError("");
    setPreview(undefined);
    try {
      const data = await suggestInstagramRule(input.data);
      if ("error" in data) setError(data.error ?? "Revise os dados da automação.");
      else setPreview({ ...data, caption, link: destination });
    } catch {
      setError(
        "Não foi possível gerar a sugestão. Tente novamente ou configure manualmente.",
      );
    } finally {
      setBusy(false);
    }
  }
  const rule =
    preview?.caption === caption && preview.link === destination
      ? preview.rule
      : null;
  const stage = stages.find((s) => s.id === rule?.entryStageId);
  return (
    <section className="grid min-w-0 gap-2 rounded-xl border bg-muted/40 p-3 text-sm [overflow-wrap:anywhere]">
      <label className="grid gap-1">
        Link para o botão (opcional)
        <Input
          value={destination}
          disabled={disabled || busy}
          placeholder="https://… ou deixe vazio para respostas rápidas"
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <Button
        type="button"
        variant="outline"
        disabled={busy || disabled}
        className="h-auto min-h-10 max-w-full justify-self-start whitespace-normal"
        onClick={generate}
      >
        <Sparkles size={16} />
        {busy ? "Gerando sugestão…" : "Gerar automação com IA"}
      </Button>
      {error && <p role="alert">{error}</p>}
      {rule && (
        <div className="grid gap-2" aria-live="polite">
          <strong>
            {preview?.demo ? "Simulação local · " : ""}
            {rule.name}
          </strong>
          <p>
            {rule.product} · {stage?.funnel} / {stage?.name} ·{" "}
            {preview?.agentName || "Regras do canal"}
          </p>
          <p>Gatilhos · {rule.keywords.join(", ")}</p>
          <ul className="list-disc pl-5">
            {[rule.publicText, ...(rule.publicVariants ?? [])].map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
          <p>Direct · {rule.privateText}</p>
          <p>Após resposta · {rule.buttons?.map((b) => b.label).join(" · ")}</p>
          <p className="text-xs">
            Aplicar substitui os campos da regra em edição. Revise antes de
            salvar.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={disabled || !stage}
              onClick={() => {
                onApply(rule);
                setPreview(undefined);
              }}
            >
              Aplicar sugestão
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPreview(undefined)}
            >
              Descartar
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
