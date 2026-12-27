import { getSql } from "@/lib/db";
import { withAuth, apiError } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { diagnose } from "@/server/management/diagnose";
import { groupRadar } from "@/lib/mission-planning";
export const GET = withAuth(async (s, _req: Request) => {
  const denied = () =>
    apiError(403, "permission", "Acesso restrito ao proprietário.");
  if (s.role !== "owner" || !canUseModule(s, "agent")) return denied();
  const [m] =
    await getSql()`select id from member where organization_id=${s.organizationId} and user_id=${s.userId} and role='owner' and not team_invitation_pending`;
  if (!m) return denied();
  return Response.json(groupRadar(await diagnose(s.organizationId, m.id)), {
    headers: { "Cache-Control": "private, no-store" },
  });
});
