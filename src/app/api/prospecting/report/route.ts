import { apiError } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { companyReport } from "@/server/prospecting/company-report";
import { companyRoute } from "@/server/prospecting/company-http";

export const GET = companyRoute(async (session) => {
  if (!canUseModule(session, "prospecting"))
    return apiError(403, "denied", "Sem acesso aos resultados de prospecção.");
  const data = await companyReport(
    session.organizationId,
    canUseModule(session, "finance"),
  );
  return Response.json(data, {
    headers: { "Cache-Control": "private, no-store" },
  });
});
