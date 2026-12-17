import { getSql } from "@/lib/db";
import { automatic, route, type Agent } from "@/lib/agent-team";
import { restrictAgent } from "@/lib/agent-graph";
import { context, published } from "@/server/ai/team-store";
import { vistaAjustesIa } from "@/server/ai/settings";
import type { RecoveryApproval } from "@/lib/followup";

export type Specialist = { agent: Agent; revision: number; channel: string };
type Choice =
  { ok: true; specialist: Specialist } | { ok: false; reason: string };

export async function chooseSpecialist(
  org: string,
  conversation: string,
  approval?: RecoveryApproval,
): Promise<Choice> {
  const { config, revision } = await published(org);
  if (!config.enabled)
    return { ok: false, reason: "A central de agentes está desativada." };
  if (approval && approval.revision !== revision)
    return { ok: false, reason: "A versão da equipe mudou. Revise o retorno." };
  const c = await context(
    org,
    conversation,
    config.rules.some((r) => !!r.city),
  );
  if (!c?.live || !c.stage || config.channels[c.channel] !== "auto")
    return {
      ok: false,
      reason: "Confira a conexão, a etapa e o modo Automático do canal.",
    };
  const [last] = await getSql()<
    { text: string | null; previous: string | null }[]
  >`
    select m.text,(select t.agent from agent_turn t where t.organization_id=m.organization_id
      and t.conversation_id=m.conversation_id and t.state in ('sent','approved')
      order by t.created_at desc,t.id desc limit 1) previous from message m
      where m.organization_id=${org} and m.conversation_id=${conversation} and m.id=${c.latest} and m.direction='in'
      and m.type not in ('revoked','system')`;
  if (!last?.text?.trim())
    return {
      ok: false,
      reason: "Não há mensagem de texto do cliente para definir a rota.",
    };
  const d = route(config, {
    ...c,
    text: last.text,
    previous: last.previous ?? "",
  });
  const a = d.agent && restrictAgent(d.agent, d.graphRun);
  if (
    d.mode !== "auto" ||
    !a ||
    d.link?.mode === "review" ||
    d.link?.stage ||
    d.requestedHuman ||
    d.graphRun?.direct ||
    d.graphRun?.document ||
    !a.permissions.includes("history") ||
    !automatic(a, { action: "followup", detail: "Retomada comercial" })
  )
    return {
      ok: false,
      reason:
        "A rota precisa de um agente automático com histórico e permissão para programar follow-up automaticamente.",
    };
  if (approval && a.id !== approval.agent)
    return { ok: false, reason: "O agente da rota mudou. Revise o retorno." };
  if (a.policy?.maxTurns) {
    const [totals] =
      await getSql()`select count(*)::int n from agent_turn where organization_id=${org}
      and conversation_id=${conversation} and agent=${a.id} and state in ('approved','sent') and created_at>now()-interval '24 hours'`;
    if (totals!.n >= a.policy.maxTurns)
      return { ok: false, reason: "Limite de interações do agente atingido." };
  }
  if (!(await vistaAjustesIa(org)).activa)
    return { ok: false, reason: "Configure o provedor de IA." };
  return { ok: true, specialist: { agent: a, revision, channel: c.channel } };
}
