import { apiError, parseBody, withAuth } from "@/lib/api";
import { checkRateLimit } from "@/lib/rate-limit";
import { connectorSchema } from "@/lib/agent-connectors";
import { mismoOrigen } from "@/server/oauth/puerta";
import { ConnectorError, consult, ticket } from "@/server/ai/agent-connectors";
export const POST = withAuth(async (s, req: Request) => {
  if (s.role !== "owner" || !mismoOrigen(req))
    return apiError(403, "owner", "Acesso restrito ao proprietário.");
  if (
    !checkRateLimit("agent-connector:" + s.organizationId, {
      max: 10,
      windowMs: 60000,
    }).allowed
  )
    return apiError(429, "rate", "Aguarde um minuto.");
  const b = await parseBody(req, connectorSchema);
  if (!b.ok) return b.response;
  try {
    const body = await consult(b.data);
    return Response.json(
      { body, receipt: ticket(s.organizationId, b.data) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (e) {
    return apiError(
      422,
      "connection",
      e instanceof ConnectorError
        ? e.message
        : "Não foi possível consultar a fonte. Confira a credencial, o formato e a disponibilidade do serviço.",
    );
  }
});
