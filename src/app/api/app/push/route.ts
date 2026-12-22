import { withAuth, apiError, parseBody } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { getEnv } from "@/lib/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { pushConfig } from "@/server/push/fcm";
import { preference, registration } from "@/server/push/native";

const handle = withAuth(async (viewer, req: Request) => {
  const session = await leerSesion(req.headers);
  const origin = new URL(getEnv().APP_BASE_URL).origin;
  if (
    !session ||
    session.user.id !== viewer.userId ||
    req.headers.has("sec-fetch-site") ||
    (req.method === "POST" && req.headers.get("origin") !== origin)
  ) {
    return apiError(
      403,
      "origin",
      "Use o aplicativo para alterar as notificações.",
    );
  }
  const config = pushConfig();
  const available = !!config && canUseModule(viewer, "inbox");
  const input =
    req.method === "POST" ? await parseBody(req, preference) : undefined;
  if (input && !input.ok) return input.response;
  const data = input?.data;
  if (data?.enabled && (!available || data.projectId !== config?.projectId))
    return apiError(
      409,
      "unavailable",
      "Notificações indisponíveis para esta instalação.",
    );
  if (
    data &&
    !checkRateLimit("push:" + session.session.id, { max: 20, windowMs: 60000 })
      .allowed
  )
    return apiError(
      429,
      "rate",
      "Aguarde um minuto antes de tentar novamente.",
    );
  const enabled =
    available || data
      ? await registration(
          viewer.organizationId,
          viewer.userId,
          session.session.id,
          config?.projectId ?? "",
          data,
        )
      : false;
  return Response.json(
    {
      available,
      enabled,
      ...(available ? { projectId: config?.projectId } : {}),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
});
export { handle as GET, handle as POST };
