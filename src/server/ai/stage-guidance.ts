import { siguientesDelLead } from "@/server/bot/stage";
import { getSql } from "@/lib/db";
import type { Agent } from "@/lib/agent-team";
import { herramientasEfectivas } from "@/lib/agent-roles";

export async function stageGuidance(
  org: string,
  stage: string,
  agent: Agent,
  ficha?: unknown,
) {
  if (!stage || !agent.permissions.includes("stage")) return;
  const [row] = await getSql()<{ name: string; tools: string[] | null }[]>`
    select p.name, a.tools from pipeline_stage p join agent_profile a on a.organization_id=p.organization_id
    where p.organization_id=${org} and p.id=${stage} and p.kind='open'`;
  if (!row || !herramientasEfectivas(row.tools).includes("etapa")) return;
  const read = agent.permissions.includes("ficha");
  const fields =
    read && ficha && typeof ficha === "object"
      ? (ficha as Record<string, unknown>)
      : {};
  const { nextStages, automation } = await siguientesDelLead(
    org,
    stage,
    fields,
  );
  return {
    atual: row.name,
    modo: automation.mode,
    proximas: nextStages.map((s) => {
      const rule = automation.rules.find((r) => r.stageId === s.id)!;
      return {
        id: s.id,
        nome: s.name,
        requerOrcamento: !!rule.quote,
        campos: rule.required,
        faltantes: read ? rule.missing : undefined,
        destinoAutomatico:
          automation.mode === "automatic" &&
          agent.policy?.automatic?.includes("stage") === true &&
          agent.policy.destinations?.includes(s.id) === true,
      };
    }),
  };
}
