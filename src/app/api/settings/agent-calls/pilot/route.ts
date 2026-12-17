import { withAuth, parseBody, apiError } from "@/lib/api";
import { mismoOrigen } from "@/server/oauth/puerta";
import { requestPilot, pilotCommand } from "@/server/ai/voice-pilot";
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner" || !mismoOrigen(req))
    return apiError(403, "forbidden", "Acesso restrito ao proprietário.");
  const parsed = await parseBody(req, pilotCommand);
  if (!parsed.ok) return parsed.response;
  const state = await requestPilot(s.organizationId, s.userId, parsed.data);
  if (state === "blocked")
    return apiError(
      409,
      "blocked",
      "Confira o destino e a conexão. Aguarde cinco minutos entre testes.",
    );
  if (state === "missing")
    return apiError(
      409,
      "missing",
      "Configure a chave de voz do ElevenLabs em Agentes de IA.",
    );
  return Response.json({ state });
});
