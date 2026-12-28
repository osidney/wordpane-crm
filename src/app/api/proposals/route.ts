import { canUseModule } from "@/lib/auth/crm-access";
import { quoteProperty } from "@/server/agro/service";
import { verticalActive } from "@/server/verticals/access";
import { apiError, parseBody } from "@/lib/api";
import { proposalInput } from "@/lib/proposals";
import { checkProposalContact, documentRoute } from "@/server/proposals/http";
import { listProposals, proposalDeals, saveProposal } from "@/server/proposals/service";
export const GET = documentRoute(async (s, req) => {
  const params = new URL(req.url).searchParams;
  const contactId = params.get("contactId"), leadId = params.get("leadId") || undefined;
  const showDeals = canUseModule(s,"pipeline");
  if ((leadId || params.has("choices")) && !showDeals)
    return apiError(403, "forbidden", "Acesso aos funis indisponível.");
  if (contactId) await checkProposalContact(s, contactId);
  if (params.has("choices")) {
    if (!contactId) return apiError(422, "contact", "Escolha um contato.");
    return Response.json({ deals: await proposalDeals(s.organizationId, contactId) });
  }
  return Response.json({
    proposals: await listProposals(s.organizationId, contactId, undefined, { showDeals, leadId, session: s }),
  });
});
export const POST = documentRoute(async (s, req) => {
  const result = await parseBody(req, proposalInput);
  if (!result.ok) return result.response;
  await checkProposalContact(s, result.data.contactId, result.data.leadId);
  if (result.data.agroPropertyId && (!canUseModule(s,"agro") || !canUseModule(s,"contacts") ||
    !await verticalActive(s.organizationId,"agro") ||
    !await quoteProperty(s.organizationId,result.data.agroPropertyId,result.data.contactId)))
    return apiError(422,"agro_property","A propriedade precisa estar vinculada ao cliente informado.");
  return Response.json(
    await saveProposal(s.organizationId, s.userId, result.data, undefined, canUseModule(s,'pipeline')),
    { status: 201 },
  );
});
