"use client";
import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  missionAreas,
  missionTeams,
  type MissionPlan,
} from "@/lib/ai-missions";
import type { Suggestion } from "@/lib/mission-planning";
import s from "./mission-center.module.css";
export function MissionPlanner({
  plan,
  onPlan,
}: {
  plan: MissionPlan;
  onPlan: (plan: MissionPlan) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [idea, setIdea] = useState<
      Suggestion & { goal: string; deadline?: string }
    >();
  async function suggest(useAI: boolean) {
    setBusy(true);
    setError("");
    setIdea(undefined);
    try {
      const r = await fetch("/api/agent/missions/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ goal: plan.goal, area: plan.area, useAI }),
      });
      const j = await r.json();
      if (!r.ok) {
        setError(j.error?.message || "Tente novamente.");
        return;
      }
      setIdea({ ...j, goal: plan.goal });
    } catch {
      setError("Não foi possível preparar o plano.");
    } finally {
      setBusy(false);
    }
  }
  const disabled = busy || plan.goal.trim().length < 3;
  return (
    <div className={s.stack}>
      <div className={s.line}>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => suggest(false)}
        >
          Sugerir plano local
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          onClick={() => suggest(true)}
        >
          <Sparkles size={15} /> Planejar com IA
        </Button>
      </div>
      <small>
        {busy
          ? "Analisando o objetivo…"
          : "Planejar com IA envia o objetivo e as orientações aprovadas da memória da empresa ao modelo de gestão e pode gerar custo. A opção local usa regras do CRM."}
      </small>
      {error && <p role="alert">{error}</p>}
      {idea && idea.goal === plan.goal && (
        <div
          className="grid gap-2 rounded-xl border border-[var(--border)] p-4"
          role="status"
        >
          <b>
            Atlas · {missionAreas[idea.area]} ·{" "}
            {missionTeams[idea.area].join(" e ")}
          </b>
          <small>
            {idea.source === "fallback"
              ? "IA indisponível. Sugestão local"
              : idea.source === "local"
                ? "Sugestão local"
                : "Sugestão da IA"}{" "}
            · {idea.target ?? plan.target} ações até{" "}
            {(idea.deadline ?? plan.deadline).split("-").reverse().join("/")}
          </small>
          <ol className="list-decimal pl-5">
            {idea.steps.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ol>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onPlan({
                ...plan,
                area: idea.area,
                mode: "observe",
                target: idea.target ?? plan.target,
                deadline: idea.deadline ?? plan.deadline,
                permissions: {
                  task: "ask",
                  priority: "ask",
                  stage: "ask",
                  assign: "ask",
                  followup: "ask",
                },
              });
              setIdea(undefined);
            }}
          >
            Preencher em observação
          </Button>
        </div>
      )}
      <label>
        Restringir a um trecho do título ou detalhe
        <input
          value={plan.scope ?? ""}
          maxLength={160}
          onChange={(e) => onPlan({ ...plan, scope: e.target.value })}
          placeholder="Ex. Padaria Pão Dourado"
        />
      </label>
      <small>
        Sem filtro, todos os registros elegíveis da área entram na análise.
        Confira a simulação antes de ativar.
      </small>
    </div>
  );
}
