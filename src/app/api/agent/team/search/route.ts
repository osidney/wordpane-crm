import { withAuth, apiError, parseBody } from "@/lib/api";
import { z } from "zod";
import { agentSchema } from "@/lib/agent-team";
import { searchSources } from "@/server/ai/knowledge-search";
import { checkRateLimit } from "@/lib/rate-limit";
const input = z.strictObject({
  agent: agentSchema,
  text: z.string().trim().min(1).max(4000),
  semantic: z.boolean(),
});
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner")
    return apiError(403, "forbidden", "Acesso restrito ao proprietário.");
  if (
    !checkRateLimit("team-search:" + s.organizationId + ":" + s.userId, {
      max: 60,
      windowMs: 60000,
    }).allowed
  )
    return apiError(
      429,
      "rate",
      "Aguarde um minuto antes de pesquisar novamente.",
    );
  const parsed = await parseBody(req, input);
  if (!parsed.ok) return parsed.response;
  const { agent, text, semantic } = parsed.data;
  return Response.json(
    { results: await searchSources(s.organizationId, agent, text, semantic) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
