import { apiError, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { followupEnabled } from "@/server/followup/access";
import { followupRules } from "@/server/followup/service";

export const GET = withAuth(async (s) => {
  if (s.role !== "owner" || !canUseModule(s, "inbox", true))
    return apiError(
      403,
      "forbidden",
      "Somente o proprietário pode acessar a recuperação comercial.",
    );
  const enabled = await followupEnabled(s.organizationId);
  const rules = enabled ? await followupRules(s) : { rules: [], stages: [] };
  if (!rules)
    return apiError(
      403,
      "forbidden",
      "Confira suas permissões de funil e configurações.",
    );
  return Response.json(
    { enabled, ...rules },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
