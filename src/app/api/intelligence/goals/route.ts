import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { eq } from "drizzle-orm";
import { goalCommand } from "@/lib/intelligence-goals";
import { goalsView, changeGoal } from "@/server/management/goals";
import { RuleError } from "@/server/management/store";

async function owner(s: SessionContext) {
  if (
    s.role !== "owner" ||
    !canUseModule(s, "agent", true) ||
    !canUseModule(s, "pipeline")
  )
    return;
  const m = schema.member;
  const [row] = await getDb()
    .select({ id: m.id })
    .from(m)
    .where(
      scoped(
        m.organizationId,
        s.organizationId,
        eq(m.userId, s.userId),
        eq(m.role, "owner"),
        eq(m.teamInvitationPending, false),
      ),
    )
    .limit(1);
  if (row) return { org: s.organizationId, member: String(row.id) };
}
const denied = () =>
  apiError(403, "permission", "Apenas o proprietário pode gerenciar metas.");
export const GET = withAuth(async (s) => {
  const c = await owner(s);
  return c ? Response.json(await goalsView(c.org)) : denied();
});
export const POST = withAuth(async (s, req: Request) => {
  const c = await owner(s);
  if (!c) return denied();
  const cmd = await parseBody(req, goalCommand);
  if (!cmd.ok) return cmd.response;
  try {
    await changeGoal(c, cmd.data);
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof RuleError) return apiError(409, "conflict", e.message);
    throw e;
  }
});
