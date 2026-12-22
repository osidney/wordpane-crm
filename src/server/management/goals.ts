import { getSql } from "@/lib/db";
import { getBranding } from "@/server/branding";
import { published } from "@/server/ai/team-store";
import {
  metrics,
  formatGoal,
  type Goal,
  type GoalCommand,
  type GoalsView,
} from "@/lib/intelligence-goals";
import { guard, log, RuleError, type Context } from "./store";
import { readGoals } from "./progress";

export async function goalsView(org: string): Promise<GoalsView> {
  const [data, team, branding] = await Promise.all([
    readGoals(org),
    published(org),
    getBranding(org),
  ]);
  return {
    ...data,
    agents: team.config.agents
      .filter((a) => a.enabled)
      .map(({ id, name }) => ({ id, name })),
    currency: branding.currency,
  };
}
export async function changeGoal(c: Context, cmd: GoalCommand) {
  const { org } = c,
    db = getSql();
  const branding = await getBranding(org);
  const team = await published(org);
  await db.begin(async (tx) => {
    await guard(tx, c);
    if (cmd.kind === "archive") {
      const [row] =
        await tx`update intelligence_goal set archived_at=now() where organization_id=${org} and id=${cmd.id} and archived_at is null returning metric,starts::text,ends::text`;
      if (!row) throw new RuleError("Meta indisponível. Atualize os dados.");
      await tx`update management_item set status='resolved',changed_at=now(),note='Meta arquivada.' where organization_id=${org} and manager='goals' and status='open' and finding->>'source'=${cmd.id}`;
      await log(
        tx,
        c,
        "goals",
        `Meta arquivada · ${metrics[row.metric as Goal["metric"]]} · ${row.starts} – ${row.ends}`,
      );
      return;
    }
    const allocations = cmd.allocations.map((a) => {
      const agent = team.config.agents.find(
        (x) => x.id === a.agent && x.enabled,
      );
      if (!agent)
        throw new RuleError("Selecione agentes ativos da equipe publicada.");
      return { ...a, name: agent.name };
    });
    const [duplicate] =
      await tx`select id from intelligence_goal where organization_id=${org} and metric=${cmd.metric} and archived_at is null and starts<=${cmd.ends} and ends>=${cmd.starts}
 and exists(select from jsonb_array_elements(allocations) a where a->>'agent'=any(${allocations.map((a) => a.agent)}::text[]))`;
    if (duplicate)
      throw new RuleError(
        "Já existe meta desse indicador para um dos agentes nesse período.",
      );
    await tx`insert into intelligence_goal(organization_id,metric,starts,ends,currency,allocations,guidance) values(${org},${cmd.metric},${cmd.starts},${cmd.ends},${branding.currency},${JSON.stringify(allocations)}::text::jsonb,${cmd.guidance})`;
    await log(
      tx,
      c,
      "goals",
      `Meta criada · ${metrics[cmd.metric]} · ${formatGoal(cmd.metric, branding.currency, cmd.target)} · ${cmd.starts} – ${cmd.ends} · ${allocations.length} agente(s)${cmd.guidance ? " · Com orientação" : ""}`,
    );
  });
}
