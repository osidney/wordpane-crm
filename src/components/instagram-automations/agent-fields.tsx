"use client";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { loadInstagramAgents } from "@/server/instagram/automation-suggestion";
import { matchesStage, type AgentOption } from "@/lib/instagram-suggestion";
import type { InstagramRuleSettings } from "@/lib/instagram-automations";

export function InstagramAgentFields({
  value,
  onChange,
  disabled,
}: {
  value: InstagramRuleSettings;
  onChange: (v: InstagramRuleSettings) => void;
  disabled?: boolean;
}) {
  const [agents, setAgents] = useState<AgentOption[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    loadInstagramAgents()
      .then((a) => {
        if (live) setAgents(a);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, []);
  const options =
    agents?.filter((a) =>
      matchesStage(a, { id: value.entryStageId, funnel_id: value.funnelId }),
    ) ?? [];
  const missing = value.agentId && !options.some((a) => a.id === value.agentId);
  return (
    <div className="grid min-w-0 gap-3 text-sm">
      <label className="grid gap-1.5">
        Produto ou serviço (opcional)
        <Input
          disabled={disabled}
          maxLength={160}
          value={value.product ?? ""}
          onChange={(e) =>
            onChange({ ...value, product: e.target.value || undefined })
          }
        />
      </label>
      <label className="grid min-w-0 gap-1.5">
        Agente preferencial no Direct
        <select
          disabled={disabled || (!agents && !failed)}
          className="min-h-10 w-full min-w-0 rounded-xl border border-input bg-background px-3"
          value={value.agentId ?? ""}
          onChange={(e) =>
            onChange({ ...value, agentId: e.target.value || undefined })
          }
        >
          <option value="">Seguir regras do canal</option>
          {missing && (
            <option disabled value={value.agentId}>
              {agents ? "Agente indisponível" : "Verificando agente…"}
            </option>
          )}
          {options.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </label>
      <p className="text-xs text-muted-foreground">
        {failed
          ? "Não foi possível verificar a equipe."
          : missing && agents
            ? "Escolha outro agente ou siga as regras do canal."
            : options.length
              ? "Preferência para o início do atendimento, respeitando horários e regras da equipe."
              : "Apenas agentes publicados com regra geral compatível com o Instagram e a etapa aparecem aqui."}
      </p>
    </div>
  );
}
