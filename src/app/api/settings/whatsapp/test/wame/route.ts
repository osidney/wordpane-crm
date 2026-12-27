import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { checkRateLimit } from "@/lib/rate-limit";
import { inspectWameInstance, wameDiagnosticEnabled, wameKey } from "@/server/wame/instance";

export const dynamic = "force-dynamic";

const schema = z.object({ key: wameKey }).strict();
const errors = {
  credentials: [422, "A WAME recusou a chave. Confira a instância e tente novamente."],
  unavailable: [503, "Não foi possível consultar a WAME. Tente novamente em instantes."],
  invalid_response: [502, "A WAME não retornou o estado da instância. Confira o painel do provedor."],
  rate_limited: [429, "Limite de consultas atingido. Aguarde um minuto e tente novamente."],
} as const;

export const POST = withAuth(async (session, req: Request) => {
  if (!wameDiagnosticEnabled()) return apiError(404, "disabled", "Diagnóstico indisponível.");
  if (!canConfigure(session.role)) return apiError(403, "forbidden", "Apenas administradores podem testar a conexão.");
  if (!req.headers.get("content-type")?.toLowerCase().startsWith("application/json"))
    return apiError(415, "content_type", "Use o formato JSON.");
  const limit = checkRateLimit(`wame:test:${session.organizationId}:${session.userId}`, { max: 6, windowMs: 60_000 });
  if (!limit.allowed) return apiError(429, "rate_limited", errors.rate_limited[1]);
  const body = await parseBody(req, schema);
  if (!body.ok) return apiError(422, "invalid_key", "Informe apenas a chave da instância WAME.");
  const result = await inspectWameInstance(body.data.key);
  if (!result.ok) {
    const [status, message] = errors[result.reason];
    return apiError(status, result.reason, message);
  }
  return Response.json(result, { headers: { "Cache-Control": "private, no-store" } });
});
