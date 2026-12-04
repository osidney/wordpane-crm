import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import {
  enabled as campaignsEnabled,
  CampaignError,
} from "@/server/campaigns/service";
import { mismoOrigen } from "@/server/oauth/puerta";
import { prospectingEnabled } from "@/server/prospecting/access";
import {
  campaignOptions,
  includeProspects,
  selection,
  SelectionError,
} from "@/server/prospecting/campaign-drafts";

async function canManage(org: string, role: string) {
  if (!canConfigure(role)) return false;
  const [campaigns, prospects] = await Promise.all([
    campaignsEnabled(org),
    prospectingEnabled(org),
  ]);
  return campaigns && prospects;
}
const denied = () =>
  apiError(
    403,
    "forbidden",
    "Os módulos de Prospecção e Campanhas precisam estar ativos para uma conta administrativa.",
  );
export const GET = withAuth(async (session) => {
  if (!(await canManage(session.organizationId, session.role))) return denied();
  return Response.json(await campaignOptions(session.organizationId));
});
export const POST = withAuth(async (session, req: Request) => {
  if (
    !mismoOrigen(req) ||
    !(await canManage(session.organizationId, session.role))
  )
    return denied();
  const body = await parseBody(req, selection);
  if (!body.ok) return body.response;
  try {
    return Response.json(
      await includeProspects(session.organizationId, body.data),
    );
  } catch (error) {
    if (error instanceof SelectionError)
      return Response.json(
        {
          error: { code: "prospect_campaign", message: error.message },
          skipped: error.skipped,
        },
        { status: error.status },
      );
    if (error instanceof CampaignError)
      return apiError(422, "campaign", error.message);
    throw error;
  }
});
