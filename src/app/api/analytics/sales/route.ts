import { legacyResultsAccess } from "@/server/analytics/report-access";
import { apiError, withAuth } from "@/lib/api";
import { getBranding } from "@/server/branding";
import { PeriodError, periodFromRequest } from "@/server/analytics/period";
import { salesBlock } from "@/server/analytics/sales";

export const dynamic = "force-dynamic";

/** 019 — Ventas y embudo del periodo (`?from=AAAA-MM-DD&to=AAAA-MM-DD`). */
export const GET = withAuth(async (session, req: Request) => {
  if (!legacyResultsAccess(session,"sales")) return apiError(403,"permission","Seu perfil não permite consultar este relatório.");
  try {
    const [period, branding] = await Promise.all([
      periodFromRequest(session.organizationId, new URL(req.url)),
      getBranding(session.organizationId),
    ]);
    return Response.json(
      await salesBlock(session.organizationId, period, branding.currency,[...new Set(new URL(req.url).searchParams.getAll("funil"))])
    );
  } catch (err) {
    if (err instanceof PeriodError) {
      return apiError(422, "invalid_period", err.message);
    }
    throw err;
  }
});
