import { callCenterEnabled } from "@/lib/call-availability";
import { withAuth, parseBody, apiError } from "@/lib/api";
import { mismoOrigen } from "@/server/oauth/puerta";
import {
  requestPilot,
  pilotCommand,
  pilotCheck,
  preflight,
} from "@/server/ai/voice-pilot";
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner" || !mismoOrigen(req))
    return apiError(403, "forbidden", "Acesso restrito ao proprietário.");
  if (!callCenterEnabled) return apiError(403,"disabled","Central de ligações desativada.");
  const unavailable = () =>
    apiError(
      409,
      "unavailable",
      "Verifique a conexão, a chave de voz e a equipe publicada. Atualize a página para recarregar os especialistas.",
    );
  if (new URL(req.url).searchParams.get("check") === "1") {
    const check = await parseBody(req, pilotCheck);
    if (!check.ok) return check.response;
    const result = await preflight(s.organizationId, check.data);
    if (typeof result === "string") return unavailable();
    return Response.json(result.checks, {
      headers: { "Cache-Control": "no-store" },
    });
  }
  const parsed = await parseBody(req, pilotCommand);
  if (!parsed.ok) return parsed.response;
  const state = await requestPilot(s.organizationId, s.userId, parsed.data);
  if (state === "notready" || state === "stale") return unavailable();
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
