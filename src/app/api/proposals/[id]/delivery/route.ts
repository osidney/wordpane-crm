import { proposalWhatsAppMessageLimit } from "@/lib/proposals";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import {
  documentRoute,
  requireId,
  type ProposalParams,
} from "@/server/proposals/http";
import {
  dispatchStatus,
  fulfillAcceptedProposal,
  sendProposedDocument,
} from "@/server/proposals/fulfillment";

const input = z
  .object({
    action: z.enum(["send", "billing", "resendPayment"]),
    requestId: z.uuid().optional(),
    message: z.string().trim().max(proposalWhatsAppMessageLimit).optional(),
  })
  .strict();
export const GET = documentRoute(async (s, _req, ctx: ProposalParams) =>
  Response.json({
    ...(await dispatchStatus(
      s.organizationId,
      requireId((await ctx.params).id),
    )),
    canManage: canConfigure(s.role),
  }),
);
export const POST = documentRoute(async (s, req, ctx: ProposalParams) => {
  if (!canConfigure(s.role))
    return apiError(
      403,
      "forbidden",
      "A publicação e o envio financeiro exigem acesso administrativo.",
    );
  const id = requireId((await ctx.params).id),
    body = await parseBody(req, input);
  if (!body.ok) return body.response;
  const { action, requestId, message } = body.data;
  const result =
    action === "send"
      ? await sendProposedDocument(s.organizationId, id, requestId, message)
      : await fulfillAcceptedProposal(s.organizationId, id, {
          resendPayment: action === "resendPayment",
          requestId,
          manual: true,
        });
  return Response.json({ ...result, canManage: true });
});
