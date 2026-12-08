import { canUseModule } from "@/lib/auth/crm-access";
import { quoteProperty } from "@/server/agro/service";
import { verticalActive } from "@/server/verticals/access";
import { apiError, parseBody } from "@/lib/api";
import { proposalInput } from "@/lib/proposals";
import { documentRoute } from "@/server/proposals/http";
import { listProposals, saveProposal } from "@/server/proposals/service";
export const GET = documentRoute(async (s, req) =>
  Response.json({
    proposals: await listProposals(
      s.organizationId,
      new URL(req.url).searchParams.get("contactId"),
    ),
  }),
);
export const POST = documentRoute(async (s, req) => {
  const result = await parseBody(req, proposalInput);
  if (!result.ok) return result.response;
  if (result.data.agroPropertyId && (!canUseModule(s,"agro") || !canUseModule(s,"contacts") ||
    !await verticalActive(s.organizationId,"agro") ||
    !await quoteProperty(s.organizationId,result.data.agroPropertyId,result.data.contactId)))
    return apiError(422,"agro_property","A propriedade precisa estar vinculada ao cliente informado.");
  return Response.json(
    await saveProposal(s.organizationId, s.userId, result.data),
    { status: 201 },
  );
});
