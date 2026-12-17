import { withAuth, apiError } from "@/lib/api";
import { enabledVerticals } from "@/server/verticals/access";
import { canUseModule } from "@/lib/auth/crm-access";

export const GET = withAuth(async (session) => {
  if (session.role !== "owner")
    return apiError(
      403,
      "forbidden",
      "Somente o proprietário pode configurar agentes.",
    );
  const active = await enabledVerticals(session.organizationId);
  return Response.json(
    {
      key: JSON.stringify([session.organizationId, session.userId]),
      active: active.filter((m) => canUseModule(session, m)),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
