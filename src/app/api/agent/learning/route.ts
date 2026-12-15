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
import { redactLearning } from "@/lib/agent-learning";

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
  const rows = await listLearning(
    s.organizationId,
    state.data,
    agent,
    page * 10,
  );
  return Response.json(
    { rows: rows.slice(0, 10), more: rows.length > 10 },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
const id = z.string().min(1).max(200),
  reason = z.string().trim().min(3).max(360);
const body = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("collect"), id, reason }),
  z.strictObject({
    op: z.literal("review"),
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
    if (
      d.state === "approved" &&
      (!d.text ||
        d.text.includes("[oculto]") ||
        redactLearning(d.text) !== d.text ||
        d.text.includes("\n"))
    )
      return apiError(
        422,
        "invalid",
        "Escreva uma orientação em uma linha sem dados pessoais.",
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
      ))
    )
      return stale();
  }
  return Response.json({ ok: true });
});
