import { apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getSettings } from "@/server/agenda/settings";
import { companyRoute } from "@/server/prospecting/company-http";
import {
  dailyQueue,
  queueQuery,
  progressQueue,
  queueAction,
} from "@/server/prospecting/cadence-queue";

export const GET = companyRoute(async (session, req) => {
  const query = queueQuery.safeParse(
    Object.fromEntries(new URL(req.url).searchParams),
  );
  if (!query.success)
    return apiError(422, "invalid", "Confira os filtros da fila.");
  const org = session.organizationId;
  return Response.json(
    await dailyQueue(org, (await getSettings(org)).timezone, query.data),
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
export const PATCH = companyRoute(async (session, req) => {
  const action = await parseBody(req, queueAction);
  if (!action.ok) return action.response;
  return Response.json(
    await progressQueue(
      session.organizationId,
      session.userId,
      canConfigure(session.role),
      action.data,
    ),
  );
});
