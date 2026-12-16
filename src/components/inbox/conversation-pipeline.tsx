"use client";

import { useState } from "react";
import type { StageDto } from "@/lib/types";
import { Button } from "@/components/ui/button";

type Props = {
  leadId: string;
  current: StageDto;
  stages: StageDto[];
  funnels: { id: string; name: string }[];
  onSaved: (stageId: string) => void;
};

export function ConversationPipeline({ leadId, current, stages, funnels, onSaved }: Props) {
  const currentFunnel = current.funnelId ?? "principal";
  const [funnel, setFunnel] = useState(currentFunnel);
  const [stage, setStage] = useState(current.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const transferring = funnel !== currentFunnel;
  const options = stages.filter((option) =>
    (option.funnelId ?? "principal") === funnel && (!transferring || option.kind === "open")
  );
  const changed = transferring || stage !== current.id;
  const canSave = changed && options.some((option) => option.id === stage);
  const field = "mt-1 block w-full rounded-md border bg-background p-2 text-sm";

  async function save() {
    if (busy || !canSave) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/pipeline/leads/" + encodeURIComponent(leadId), {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stageId: stage, position: 0, transfer: transferring }),
      });
      if (!response.ok) throw new Error((await response.json()).error?.message);
      onSaved(stage);
    } catch (failure) {
      setError(failure instanceof Error && failure.message
        ? failure.message
        : "Não foi possível atualizar o funil ou a etapa.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <label className="block text-xs">
        Funil de vendas
        <select
          className={field}
          value={funnel}
          disabled={busy}
          onChange={(event) => {
            const id = event.target.value;
            setFunnel(id);
            setStage(id === currentFunnel ? current.id : "");
            setError("");
          }}
        >
          {funnels.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select>
      </label>
      <label className="block text-xs">
        Etapa
        <select
          className={field}
          value={stage}
          disabled={busy || !options.length}
          onChange={(event) => {
            setStage(event.target.value);
            setError("");
          }}
        >
          {!stage && <option value="">{options.length ? "Selecione a etapa" : "Nenhuma etapa disponível"}</option>}
          {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
        </select>
      </label>
      {changed && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy || !canSave} onClick={() => void save()}>
            {transferring ? "Mudar de funil de vendas" : "Salvar etapa"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setFunnel(currentFunnel);
              setStage(current.id);
              setError("");
            }}
          >
            Cancelar
          </Button>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-danger-text">{error}</p>}
    </div>
  );
}
