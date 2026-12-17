import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { canReadConversation } from "@/server/access/scope";
import {
  collectLearning,
  listLearning,
  reviewLearning,
} from "@/server/ai/team-learning";
import { learningIssue } from "@/lib/agent-learning";

import { agentSchema } from "@/lib/agent-team";
import { learningStats, runLearning } from "@/server/ai/learning-lab";

export const maxDuration = 300;
const denied = () => apiError(403, "forbidden", "Sem acesso ao aprendizado.");
const stale = () =>
  apiError(
    409,
    "stale",
    "Sugestão indisponível ou já registrada. Atualize a tela.",
  );
const states = z.enum(["pending", "approved", "rejected", "reverted"]);
export const GET = withAuth(async (s, req: Request) => {
  if (s.role !== "owner") return denied();
  const params = new URL(req.url).searchParams;
  const state = states.safeParse(params.get("state") ?? "pending");
  const page = Number(params.get("page") ?? 0);
  const agent = params.get("agent") ?? "";
  if (
    !state.success ||
    agent.length > 160 ||
    !Number.isInteger(page) ||
    page < 0 ||
    page > 100000
  )
    return apiError(400, "invalid", "Filtro inválido.");
  const [rows, stats] = await Promise.all([
    listLearning(s.organizationId, state.data, agent, page * 10),
    learningStats(s.organizationId, agent),
  ]);
  return Response.json(
    { stats, rows: rows.slice(0, 10), more: rows.length > 10 },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
const id = z.string().min(1).max(200),
  reason = z.string().trim().min(3).max(360);
const body = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("test"),
    id,
    agent: agentSchema,
    text: z.string().trim().min(1).max(2000),
    revision: z.int().positive(),
  }),
  z.strictObject({ op: z.literal("collect"), id, reason }),
  z.strictObject({
    op: z.literal("review"),
    agent: agentSchema.optional(),
    run: z.uuid().optional(),
    manual: z.boolean().optional(),
    id,
    reason,
    state: z.enum(["approved", "rejected", "reverted"]),
    text: z.string().trim().max(2000),
    revision: z.int().positive(),
  }),
]);
export const POST = withAuth(async (s, req: Request) => {
  const parsed = await parseBody(req, body);
  if (!parsed.ok) return parsed.response;
  const d = parsed.data,
    org = s.organizationId;
  if (d.op === "collect") {
    if (!canUseModule(s, "inbox", true)) return denied();
    const [turn] =
      await getSql()`select conversation_id from agent_turn where organization_id=${org} and id=${d.id}`;
    if (!turn || !(await canReadConversation(s, turn.conversation_id)))
      return denied();
    if (!(await collectLearning(org, d.id, s.userId, d.reason))) return stale();
  } else {
    if (s.role !== "owner") return denied();
    const issue =
      d.op === "test" || d.state === "approved" ? learningIssue(d.text) : "";
    if (issue) return apiError(422, "invalid", issue);
    if (d.op === "test") {
      try {
        const run = await runLearning(org, d.id, d.agent, d.text, d.revision);
        if (!run) return stale();
        return Response.json(
          { run },
          { headers: { "Cache-Control": "private, no-store" } },
        );
      } catch {
        return apiError(
          502,
          "lab_failed",
          "Não foi possível concluir a comparação. Confira o modelo do agente e o avaliador. Nenhuma aprovação foi feita.",
        );
      }
    }
    const proof =
      d.state === "approved" && d.agent && d.manual && !d.run
        ? { agent: d.agent, id: null, manual: true as const }
        : d.state === "approved" && d.agent && d.run && !d.manual
          ? {
              id: d.run,
              agent: d.agent,
            }
          : undefined;
    if (d.state === "approved" && !proof)
      return apiError(
        422,
        "missing",
        "Compare a orientação no Laboratório antes de aprovar.",
      );
    const [reviewer] =
      await getSql()`select u.name from member m join "user" u on u.id=m.user_id where m.organization_id=${org} and m.user_id=${s.userId}`;
    if (!reviewer) return denied();
    if (
      !(await reviewLearning(
        org,
        d.id,
        reviewer.name,
        d.state,
        d.reason,
        d.text,
        d.revision,
        s.userId,
        proof,
      ))
    )
      return proof
        ? apiError(
            409,
            "stale",
            "Confira se o perfil mudou ou se o teste expirou. Atualize a fila e repita a comparação.",
          )
        : stale();
  }
  return Response.json({ ok: true });
});
