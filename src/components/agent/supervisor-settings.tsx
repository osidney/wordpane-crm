"use client";
import { useEffect, useState } from "react";
import type { Team, Directory, Option } from "@/lib/agent-team";
import {
  supervisorConfigSchema,
  type SupervisorConfig,
  type SupervisorStatus,
} from "@/lib/supervisor-config";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { ShieldCheck } from "lucide-react";
import { Field, field, grid, muted, row, stamp } from "./team-ui";
const url = "/api/agent/supervisor/config";
const inputs = [
  ["sample", "Amostragem (%)", 100, 1],
  ["dailyLimit", "Análises por dia", 1000, 1],
  ["cost", "Custo estimado por análise (R$)", 100000, 0.0001],
  ["dailyBudget", "Limite diário estimado (R$)", 100000, 0.0001],
] as const;
export function SupervisorSettings({
  team,
  options,
  close,
}: {
  team: Team;
  options: Directory;
  close: () => void;
}) {
  const [status, show] = useState<SupervisorStatus>();
  const [draft, change] = useState<SupervisorConfig>();
  const [busy, wait] = useState(false);
  const [feedback, tell] = useState("");
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(url, { signal: ctrl.signal, cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = await r.json();
        if (!ctrl.signal.aborted) {
          show(data);
          change(data.config);
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted)
          tell(
            "Não foi possível carregar as regras. Feche a janela e tente novamente.",
          );
      });
    return () => ctrl.abort();
  }, []);
  const channels = options.channels.filter(
    (c) =>
      team.channels[c.id] &&
      team.channels[c.id] !== "human" &&
      !c.name.endsWith(" · indisponível"),
  );
  const profiles = team.agents.filter((a) => a.enabled);
  const invalid =
    draft?.enabled &&
    (!team.enabled ||
      draft.agents.some((id) => !profiles.some((a) => a.id === id)) ||
      draft.channels.some((id) => !channels.some((c) => c.id === id)));
  function patch(changes: Partial<SupervisorConfig>) {
    if (!draft) return;
    change({ ...draft, ...changes });
    tell("");
  }
  async function save() {
    if (!draft || !status || busy) return;
    wait(true);
    tell("");
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: status.revision, config: draft }),
      });
      const data = await r.json();
      if (!r.ok) {
        tell(data.error?.message || "Confira os campos e tente novamente.");
        return;
      }
      show(data);
      change(data.config);
      tell("Configuração salva.");
    } catch {
      tell(
        "Não foi possível confirmar. Reabra a janela para conferir as regras.",
      );
    } finally {
      wait(false);
    }
  }
  function scope(key: "agents" | "channels", title: string, list: Option[]) {
    if (!draft) return;
    const selected = draft[key];
    const missing = selected.filter(
      (id) => !list.some((item) => item.id === id),
    );
    return (
      <fieldset className="min-w-0 rounded-xl border px-3 pb-2">
        <legend className="px-1 text-xs font-bold">
          {title} · {selected.length}
        </legend>
        <div className="max-h-36 overflow-y-auto">
          {!list.length && (
            <p className={muted}>
              Nenhuma opção disponível na equipe publicada.
            </p>
          )}
          {list.map((item) => (
            <label
              key={item.id}
              className="flex cursor-pointer items-center gap-2 py-2"
            >
              <input
                type="checkbox"
                checked={selected.includes(item.id)}
                onChange={(e) =>
                  patch({
                    [key]: e.target.checked
                      ? [...selected, item.id]
                      : selected.filter((id) => id !== item.id),
                  })
                }
              />
              <span className="min-w-0 break-words">{item.name}</span>
            </label>
          ))}
          {!!missing.length && (
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                patch({ [key]: selected.filter((id) => !missing.includes(id)) })
              }
            >
              Remover indisponíveis ({missing.length})
            </Button>
          )}
        </div>
      </fieldset>
    );
  }
  const stats = status?.stats;
  return (
    <CrmDialog
      title="Auditoria automática"
      icon={ShieldCheck}
      onClose={close}
      busy={busy}
      footer={
        <>
          <Button variant="outline" disabled={busy} onClick={close}>
            Fechar
          </Button>
          <Button
            onClick={save}
            disabled={
              busy ||
              invalid ||
              !supervisorConfigSchema.safeParse(draft).success ||
              JSON.stringify(draft) === JSON.stringify(status?.config)
            }
          >
            {busy ? "Salvando…" : "Salvar regras"}
          </Button>
        </>
      }
    >
      {draft && stats ? (
        <fieldset disabled={busy} className="grid min-w-0 gap-4 text-sm">
          <div className="rounded-xl bg-subtle p-3">
            <div className={row}>
              <strong>Fila de auditoria</strong>
              <span className={stamp}>
                {status.config.enabled ? "Ativa" : "Desativada"}
              </span>
            </div>
            <p className="my-1">
              {stats.waiting} na fila · {stats.done} concluídas · {stats.failed}{" "}
              falhas
            </p>
            <p className={muted}>
              Hoje (UTC) · {stats.used} chamadas ·{" "}
              {stats.spent.toLocaleString("pt-BR", {
                style: "currency",
                currency: "BRL",
                maximumFractionDigits: 4,
              })}{" "}
              estimados
            </p>
          </div>
          <div>
            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => patch({ enabled: e.target.checked })}
              />
              Auditar novas decisões
            </label>
            <p className={muted + " mt-1"}>
              A IA avalia as decisões dos agentes nos canais selecionados e pode
              consumir créditos do provedor. Use as tarifas do modelo de
              avaliação para estimar os gastos.
            </p>
          </div>
          <div className={grid}>
            {scope("channels", "Canais", channels)}
            {scope("agents", "Agentes", profiles)}
          </div>
          <div className={grid}>
            {inputs.map(([key, label, max, step]) => (
              <Field label={label} key={key}>
                <input
                  type="number"
                  className={field}
                  min={step}
                  max={max}
                  step={step}
                  value={draft[key] || ""}
                  onChange={(e) => patch({ [key]: Number(e.target.value) })}
                />
              </Field>
            ))}
          </div>
          <p className={muted}>
            A fila retoma automaticamente após falhas temporárias ou na
            renovação do limite diário à meia-noite UTC. O custo real depende do
            provedor.
          </p>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1"
              checked={draft.pause}
              onChange={(e) => patch({ pause: e.target.checked })}
            />
            Pausar respostas automáticas na conversa até a equipe resolver o
            incidente de risco alto.
          </label>
          {invalid ? (
            <p role="alert">
              Ative a central e selecione apenas canais e agentes disponíveis na
              equipe publicada.
            </p>
          ) : draft.enabled &&
            (!draft.channels.length || !draft.agents.length) ? (
            <p role="status">Selecione pelo menos um canal e um agente.</p>
          ) : (
            !supervisorConfigSchema.safeParse(draft).success && (
              <p role="alert">
                Use amostragem de 1 a 100%, limite entre 1 e 1.000 análises e
                valores positivos de até R$ 100.000 com até quatro casas
                decimais. O custo por análise deve caber no limite diário.
              </p>
            )
          )}
        </fieldset>
      ) : (
        !feedback && <p>Carregando regras…</p>
      )}
      {feedback && (
        <p className="mt-3 rounded-xl border p-3" role="status">
          {feedback}
        </p>
      )}
    </CrmDialog>
  );
}
