import { recoveryResults } from "@/server/followup/recovery-results";
import { apiError, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { followupEnabled } from "@/server/followup/access";
import { previewRecovery, followupRules } from "@/server/followup/service";

export const GET = withAuth(async (s, req: Request) => {
  if (s.role !== "owner" || !canUseModule(s, "inbox", true))
    return apiError(
      403,
      "forbidden",
      "Somente o proprietário pode acessar a recuperação comercial.",
    );
  const id = new URL(req.url).searchParams.get("conversation");
  if (id) {
    if (id.length > 160)
      return apiError(422, "conversation", "Escolha uma conversa.");
    return Response.json(await previewRecovery(s, id), {
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  const enabled = await followupEnabled(s.organizationId);
  const rules = enabled ? await followupRules(s) : { rules: [], stages: [] };
  if (!rules)
    return apiError(
      403,
      "forbidden",
      "Confira suas permissões de funil e configurações.",
    );
  return Response.json(
    { enabled, ...rules, results: enabled ? await recoveryResults(s) : [] },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
