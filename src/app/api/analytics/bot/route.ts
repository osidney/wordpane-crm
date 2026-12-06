import { legacyResultsAccess } from "@/server/analytics/report-access";
import { apiError, withAuth } from "@/lib/api";
import { PeriodError, periodFromRequest } from "@/server/analytics/period";
import { botBlock } from "@/server/analytics/bot";

export const dynamic = "force-dynamic";

/** 019 — El trabajo del agente. Las citas, solo con la bandera AGENDA. */
export const GET = withAuth(async (session, req: Request) => {
  if (!legacyResultsAccess(session,"bot")) return apiError(403,"permission","Seu perfil não permite consultar este relatório.");
  try {
    const period = await periodFromRequest(session.organizationId, new URL(req.url));
    return Response.json(await botBlock(session.organizationId, period));
  } catch (err) {
    if (err instanceof PeriodError) {
      return apiError(422, "invalid_period", err.message);
    }
    throw err;
  }
});
