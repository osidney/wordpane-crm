import { apiError, withAuth } from "@/lib/api";
import { executive } from "@/server/intelligence/brief";
import { periods, type Range } from "@/lib/intelligence/brief";
import { checkRateLimit } from "@/lib/rate-limit";

export const GET = withAuth(async (s, req: Request) => {
  if (s.role !== "owner")
    return apiError(403, "permission", "Restrito ao proprietário.");
  const range = new URL(req.url).searchParams.get("range") ?? "rolling";
  if (!Object.hasOwn(periods, range))
    return apiError(422, "range", "Selecione um período válido.");
  if (
    !checkRateLimit("executive:" + s.organizationId + ":" + s.userId, {
      windowMs: 60000,
      max: 24,
    }).allowed
  )
    return apiError(
      429,
      "rate",
      "Aguarde um minuto antes de atualizar novamente.",
    );
  return Response.json(await executive(s, range as Range), {
    headers: { "Cache-Control": "private, no-store" },
  });
});
