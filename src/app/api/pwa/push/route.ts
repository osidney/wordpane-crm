import { withAuth, apiError, parseBody } from "@/lib/api";

import { leerSesion } from "@/lib/auth/leer-sesion";
import { getEnv } from "@/lib/env";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  pushConfig,
  preference,
  registration,
  preferences,
  topicInput,
} from "@/server/push/web";

const handle = withAuth(async (viewer, req: Request) => {
  const session = await leerSesion(req.headers);
  const origin = new URL(getEnv().APP_BASE_URL).origin;
  if (
    !session ||
    session.user.id !== viewer.userId ||
    (req.method === "POST" && req.headers.get("origin") !== origin)
  ) {
    return apiError(403, "origin", "Use o CRM para alterar as notificações.");
  }
  const config = pushConfig();

  const input =
    req.method === "POST"
      ? await parseBody(req, preference.or(topicInput))
      : undefined;
  if (input && !input.ok) return input.response;
  const data = input?.data && "enabled" in input.data ? input.data : undefined;
  if (
    input &&
    !checkRateLimit("pwa-push:" + session.session.id, {
      max: 20,
      windowMs: 60000,
    }).allowed
  )
    return apiError(
      429,
      "rate",
      "Aguarde um minuto antes de tentar novamente.",
    );
  const prefs = await preferences(
    viewer,
    input?.data && "topics" in input.data ? input.data.topics : undefined,
  );
  const available = !!config && prefs.availableTopics.length > 0;
  if (data?.enabled && !available)
    return apiError(
      409,
      "unavailable",
      "Notificações indisponíveis para esta instalação.",
    );
  const enabled =
    available || data
      ? await registration(
          viewer.organizationId,
          viewer.userId,
          session.session.id,
          config?.publicKey ?? "",
          data,
        )
      : false;
  return Response.json(
    {
      ...prefs,
      enabled,
      publicKey: available ? config.publicKey : null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
export { handle as GET, handle as POST };
