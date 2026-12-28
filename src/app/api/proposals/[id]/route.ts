import { canUseModule } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import { apiError, parseBody } from "@/lib/api";
import { proposalInput } from "@/lib/proposals";
import {
  checkProposalContact,
  documentRoute,
  requireId,
  type ProposalParams,
} from "@/server/proposals/http";
import { deleteProposal, proposalDetail, saveProposal } from "@/server/proposals/service";
export const GET = documentRoute(async (s, req, { params }: ProposalParams) =>
  Response.json(
    await proposalDetail(s.organizationId, requireId((await params).id), canUseModule(s,"pipeline")),
  ),
);
export const PATCH = documentRoute(
  async (s, req, { params }: ProposalParams) => {
    const input = await parseBody(req, proposalInput);
    if (!input.ok) return input.response;
    await checkProposalContact(s, input.data.contactId, input.data.leadId);
    return Response.json(
      await saveProposal(
        s.organizationId,
        s.userId,
        input.data,
        requireId((await params).id),
        canUseModule(s,"pipeline"),
      ),
    );
  },
);

export const DELETE = documentRoute(async (s, _req, { params }: ProposalParams) => {
  if (!canConfigure(s.role)) return apiError(403, "forbidden", "A exclusão de propostas exige acesso administrativo.");
  await deleteProposal(s.organizationId, requireId((await params).id));
  return Response.json({ deleted: true });
});
