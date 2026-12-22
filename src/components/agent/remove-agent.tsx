import { useState } from "react";
import { Trash2 } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { Button } from "@/components/ui/button";
import type { Agent, Team } from "@/lib/agent-team";
import { planRemoval } from "@/lib/agent-management";

export function RemoveAgent({
  team,
  agent,
  close,
  apply,
}: {
  team: Team;
  agent: Agent;
  close: () => void;
  apply: (next: Team, to: string) => void;
}) {
  const [to, select] = useState("");
  const choices = team.agents.filter((a) => a.enabled && a.id !== agent.id);
  const { next, rulesAffected, linksAffected, tests, errors } = planRemoval(
    team,
    agent.id,
    to,
  );
  const name = (id: string) =>
    team.agents.find((a) => a.id === id)?.name ?? "Equipe humana";
  const memberships=team.groups?.filter(g=>g.agents.includes(agent.id))??[];
  const lost = team.links.length - next.links.length;
  return (
    <CrmDialog confirmation="danger"
      title="Remover agente"
      description="Equipe virtual"
      icon={Trash2}
      onClose={close}
      footer={
        <>
          <Button variant="outline" data-dialog-autofocus onClick={close}>
            Cancelar
          </Button>
          <Button
            variant="destructive"
            disabled={!!errors.length}
            onClick={() => apply(next, to)}
          >
            Remover do rascunho
          </Button>
        </>
      }
    >
      <div className="grid min-w-0 gap-4 break-words text-sm">
        <p>
          Remover <strong>{agent.name}</strong> da equipe? O histórico, os
          resultados, os custos e os modelos serão preservados.
        </p>
        {!!memberships.length&&<p>Equipes afetadas · {memberships.map(g=>g.name).join(", ")}. Sem substituto, equipes que ficarem sem integrantes sairão do rascunho.</p>}
        {choices.length > 0 &&
          rulesAffected.length + linksAffected.length + tests.length + memberships.length > 0 && (
            <label className="grid min-w-0 gap-2 font-semibold">
              Transferir vínculos para
              <select
                className="h-10 w-full min-w-0 rounded-xl border bg-background px-3 font-normal"
                value={to}
                onChange={(e) => select(e.target.value)}
              >
                <option value="">Sem substituto</option>
                {choices.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.role}
                  </option>
                ))}
              </select>
            </label>
          )}
        <div className="divide-y rounded-xl border px-3">
          {(
            [
              [
                "Regras",
                rulesAffected.map(
                  (r) =>
                    "Regra " +
                    (team.rules.indexOf(r) + 1) +
                    " · " +
                    (r.graph ? "Fluxo · " : "") +
                    (r.keywords || "Todas as palavras"),
                ),
              ],
              [
                "Transferências",
                linksAffected.map(
                  (l) =>
                    name(l.source) +
                    " → " +
                    name(l.target) +
                    " · " +
                    l.keywords,
                ),
              ],
              ["Cenários críticos", tests.map((c) => c.scene.text)],
            ] as [string, string[]][]
          ).map(([label, items]) =>
            items.length ? (
              <details key={label} className="py-3">
                <summary className="cursor-pointer font-semibold">
                  {label} ({items.length})
                </summary>
                <ul className="mt-2 grid gap-1 text-muted-foreground">
                  {items.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </details>
            ) : (
              <p key={label} className="py-3 text-muted-foreground">
                {label} (0)
              </p>
            ),
          )}
        </div>
        <div aria-live="polite" className="grid gap-2">
          {to ? (
            <p>
              {name(to)} assumirá os vínculos.{" "}
              {lost > 0 &&
                "Transferências para o próprio agente serão removidas (" +
                  lost +
                  ")."}
            </p>
          ) : (
            <>
              {rulesAffected.length + linksAffected.length + tests.length >
                0 && (
                <p>
                  Sem substituto, as regras simples, transferências e cenários
                  listados serão removidos. Revise as demais regras antes de
                  publicar.
                </p>
              )}
              {rulesAffected.some((r) => r.graph) && (
                <p>
                  Nos fluxos, os destinos deste agente passarão para a equipe
                  humana, sem ações automáticas.
                </p>
              )}
            </>
          )}
          {errors.length > 0 && (
            <p role="alert" className="text-destructive">
              Revise os fluxos ou escolha outro destino. {errors[0]}
            </p>
          )}
        </div>
        <p className="rounded-xl bg-brand-tint p-3 text-brand-text">
          A mudança só entra em vigor ao publicar a equipe. Conversas anteriores
          não serão transferidas.
        </p>
      </div>
    </CrmDialog>
  );
}
