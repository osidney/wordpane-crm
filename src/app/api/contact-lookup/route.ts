import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { lookupInput } from "@/lib/contact-lookup";
import { lookupContactData } from "@/server/contact-lookup";
import { mismoOrigen } from "@/server/oauth/puerta";

export const POST = withAuth(async (session, request: Request) => {
  if (!mismoOrigen(request) || !canUseModule(session, "contacts", true))
    return apiError(403, "forbidden", "A consulta está disponível para quem pode editar contatos.");
  const body = await parseBody(request, lookupInput);
  if (!body.ok) return body.response;
  return lookupContactData(request, body.data.kind, body.data.value, `contact-lookup-user:${session.organizationId}:${session.userId}`);
});
