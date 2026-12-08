import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { todayInTz } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import { mismoOrigen } from "@/server/oauth/puerta";
import { prepareRecovery } from "@/server/my-day/recovery";

const input = z.object({
  kind: z.enum(["quote","expiry","payment"]),
  source: z.string().min(1).max(150),
});

export const POST = withAuth(async (session, req: Request) => {
  if (!mismoOrigen(req)) return apiError(403,"origin","Origem inválida.");
  const body = await parseBody(req,input);
  if (!body.ok) return body.response;
  const timezone = await businessTimezone(session.organizationId);
  const result = await prepareRecovery(session,todayInTz(new Date(),timezone),body.data.kind,body.data.source);
  return result ? Response.json(result) : apiError(409,"unavailable","Esse aviso mudou ou o canal está indisponível para resposta. Atualize o Meu dia.");
});
