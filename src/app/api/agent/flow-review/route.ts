import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { replayPath } from "@/lib/agent-path";
import { canReadConversation } from "@/server/access/scope";
import { context, published } from "@/server/ai/team-store";
import { graphInput } from "@/server/ai/team-graph-input";
import { notify, valid } from "@/server/ai/team-engine";
import { canApplyPlan } from "@/server/ai/team-actions";

const id = z.string().min(1).max(200);
const request = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("preview"),
    id,
    index: z.int().min(0).max(19),
  }),
  z.strictObject({ op: z.literal("review"), id }),
]);
const denied = () => apiError(403, "forbidden", "Sem acesso a este fluxo.");
const stale = () =>
  apiError(
    409,
    "stale",
    "O fluxo mudou ou uma ação pode ter começado. Confira a conversa.",
  );

export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner") return denied();
  const b = await parseBody(req, request);
  if (!b.ok) return b.response;
  const data = b.data,
    org = s.organizationId,
    pg = getSql();
  const [turn] =
    await pg`select conversation_id, message_id, revision, result->'graphRun' run, result->'graphInputs' inputs
    from agent_turn where organization_id=${org} and id=${data.id} and result?'graphRun'`;
  if (!turn || !(await canReadConversation(s, turn.conversation_id)))
    return denied();

  if (data.op === "preview") {
    const { config } = await published(org, turn.revision);
    const graph = config.rules.find((r) => r.id === turn.run.ruleId)?.graph;
    const needsCity = graph?.nodes.some(
      (n) => n.type === "condition" && n.field === "city",
    );
    const [scene, text] = await Promise.all([
      context(org, turn.conversation_id, needsCity),
      graphInput(org, turn.conversation_id, turn.message_id, turn.inputs),
    ]);
    if (!scene || !text)
      return apiError(422, "missing", "Mensagem ou conversa indisponível.");
    const replay = replayPath(config, turn.run, data.index, {
      ...scene,
      previous: "",
      text,
    });
    if (!replay) return stale();
    return Response.json(replay);
  }

  // A preflight failure can only return to human review, never auto-execute.
  // executePlan records 'started' before the first effect, even if it times out.
  const current = await valid(org, data.id);
  if (!current?.a || current.r.state !== "failed") return stale();
  if (
    !canUseModule(s, "inbox", true) ||
    !canApplyPlan(s, current.a, current.r.result)
  )
    return denied();
  const [claimed] =
    await pg`update agent_turn t set state='pending',updated_at=now(),
    reason='Sequência devolvida para revisão após falha antes da primeira ação.',
    result=result||jsonb_build_object('reviewedBy',${s.userId}::text,'reviewedAt',now(),'previousReason',reason)
    where organization_id=${org} and id=${data.id} and state='failed'
      and mode in ('auto','copilot') and result->>'failurePhase' in ('thinking','applying')
      and not (result ?| array['started','completed','executed','challenge','reviewedAt','followupId'])
      and result?'plan' and result?'graphRun'
      and not exists(select 1 from agent_team_version v where v.organization_id=t.organization_id and v.revision>t.revision)
      and not exists(select 1 from agent_turn newer where newer.organization_id=t.organization_id
         and newer.conversation_id=t.conversation_id and newer.id<>t.id and newer.created_at>=t.created_at)
      and not exists(select 1 from message m where m.organization_id=t.organization_id
         and m.conversation_id=t.conversation_id and m.direction in ('in','out') and m.created_at>t.created_at)
    returning id`;
  if (!claimed) return stale();
  notify(org, turn.conversation_id);
  return Response.json({ ok: true });
});
