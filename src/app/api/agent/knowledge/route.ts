import { withAuth, apiError, parseBody } from "@/lib/api";
import { command } from "@/lib/knowledge-sources";
import { checkRateLimit } from "@/lib/rate-limit";
import { listSources, manageSource } from "@/server/ai/knowledge";
const denied = () =>
  apiError(403, "forbidden", "Somente o proprietário pode gerenciar as bases.");
export const GET = withAuth(async (s) =>
  s.role === "owner"
    ? Response.json(await listSources(s.organizationId), {
        headers: { "Cache-Control": "private, no-store" },
      })
    : denied(),
);
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner") return denied();
  const b = await parseBody(req, command);
  if (!b.ok) return b.response;
  if (
    b.data.op === "check" &&
    !checkRateLimit("agent-source:" + s.organizationId, {
      max: 10,
      windowMs: 60000,
    }).allowed
  )
    return apiError(429, "rate", "Aguarde um minuto.");
  if (!(await manageSource(s.organizationId, b.data)))
    return apiError(
      409,
      "stale",
      "Confira a versão, o acesso e se esta fonte já existe. Atualize a lista antes de repetir.",
    );
  return Response.json({ ok: true });
});
