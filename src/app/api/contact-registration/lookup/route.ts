import { apiError, parseBody } from "@/lib/api";
import { lookupInput } from "@/lib/contact-lookup";
import { checkRateLimit, clientIp } from "@/lib/rate-limit";
import { lookupContactData } from "@/server/contact-lookup";
import { ContactProfileError } from "@/server/contact-profile";
import { registrationBody, registrationLookupAccess } from "@/server/contact-registration";
import { mismoOrigen } from "@/server/oauth/puerta";

const input = lookupInput.extend({ token: registrationBody.shape.token }).strict();

export async function POST(request: Request) {
  if (!mismoOrigen(request)) return apiError(403, "forbidden", "Origem não autorizada.");
  if (!checkRateLimit(`registration-lookup:${clientIp(request.headers)}`, { max: 80, windowMs: 60_000 }).allowed)
    return apiError(429, "lookup_limit", "Aguarde um minuto antes de consultar novamente.");
  const parsed = await parseBody(request, input);
  if (!parsed.ok) return parsed.response;
  try {
    const access = await registrationLookupAccess(parsed.data.token);
    return await lookupContactData(request, parsed.data.kind, parsed.data.value, `contact-lookup-link:${access.key}`, access);
  } catch (error) {
    return error instanceof ContactProfileError
      ? apiError(error.status, "registration", error.message)
      : apiError(502, "lookup_unavailable", "Não foi possível consultar agora. Preencha os dados manualmente.");
  }
}
