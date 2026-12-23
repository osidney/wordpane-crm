import { callCenterEnabled } from "@/lib/call-availability";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { mismoOrigen } from "@/server/oauth/puerta";
import { callCommand } from "@/lib/agent-calls";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { eq, isNotNull, sql } from "drizzle-orm";
import { encryptSecret } from "@/lib/crypto";
import { callPage } from "@/server/ai/agent-calls";
import { pilotStatus } from "@/server/ai/voice-pilot";
const denied = () =>
  apiError(403, "forbidden", "Acesso restrito ao proprietário.");
const h = schema.callConnector;

export const GET = withAuth(async (s, req: Request) => {
  if (s.role !== "owner") return denied();
  const org = s.organizationId;
  if (new URL(req.url).searchParams.get("unlinked") === "1")
    return callPage(org, null, req);
  const result = await getDb()
    .select({
      id: h.id,
      name: h.name,
      agent_id: h.agentId,
      enabled: h.enabled,
      configured: sql<boolean>`${h.secret} is not null`,
    })
    .from(h)
    .where(scoped(h.organizationId, org))
    .orderBy(h.name, h.id);
  return Response.json(
    await Promise.all(
      result.map(async (row) => ({
        ...row,
        pilot: row.enabled ? await pilotStatus(org, row.id) : null,
      })),
    ),
    {
      headers: { "Cache-Control": "private, no-store" },
    },
  );
});

export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner" || !mismoOrigen(req)) return denied();
  if (!callCenterEnabled) return apiError(403,"disabled","Central de ligações desativada.");
  const parsed = await parseBody(req, callCommand);
  if (!parsed.ok) return parsed.response;
  const cmd = parsed.data,
    org = s.organizationId,
    db = getDb();
  if (cmd.op === "create") {
    const rows = await db
      .insert(h)
      .values({ organizationId: org, agentId: cmd.agent, name: cmd.name })
      .onConflictDoNothing()
      .returning({ id: h.id });
    if (!rows.length)
      return apiError(409, "duplicate", "Este agente já possui uma conexão.");
  } else if (cmd.op === "toggle") {
    const rows = await db
      .update(h)
      .set({
        enabled: cmd.enabled,
        secret: cmd.secret ? encryptSecret(cmd.secret) : undefined,
      })
      .where(
        scoped(
          h.organizationId,
          org,
          eq(h.id, cmd.id),
          cmd.enabled && !cmd.secret ? isNotNull(h.secret) : undefined,
        ),
      )
      .returning({ id: h.id });
    if (!rows.length)
      return apiError(
        409,
        "invalid",
        "Confira a conexão e o segredo do webhook.",
      );
  } else {
    await db.delete(h).where(scoped(h.organizationId, org, eq(h.id, cmd.id)));
  }
  return Response.json({ ok: true });
});
