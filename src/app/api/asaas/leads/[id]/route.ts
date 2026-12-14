import { parseBody } from "@/lib/api";
import { billingRoute } from "@/server/asaas/access";
import {
  createCharge,
  chargeFromProfile,
  setApproval,
  resumeCharge,
  removeCharge,
  target,
  view,
} from "@/server/asaas/charges";
import { z } from "zod";
import { actionInput, savedCharge, offerTerms } from "@/server/asaas/types";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export const GET = billingRoute(async (s, _req: Request, ctx: Context) =>
  Response.json(await view(s.organizationId, (await ctx.params).id)),
);
export const POST = billingRoute(async (s, req: Request, ctx: Context) => {
  const input = await parseBody(
    req,
    z.union([
      actionInput,
      savedCharge,
      z.object({
        action: z.literal("authorize"),
        terms: offerTerms.nullable(),
      }),
    ]),
  );
  if (!input.ok) return input.response;
  const { id } = await ctx.params;
  if (input.data.action === "removeDraft" || input.data.action === "cancelPayment")
    return Response.json(await removeCharge(s.organizationId,id,input.data.chargeId,input.data.action === "removeDraft"));
  if (input.data.action === "authorize") {
    await setApproval(s.organizationId, id, input.data.terms);
    return Response.json(await view(s.organizationId, id));
  }
  if (input.data.action === "saved")
    return Response.json(
      await chargeFromProfile(
        s.organizationId,
        id,
        input.data,
        input.data.profileVersion,
      ),
    );
  return Response.json(
    input.data.action === "create"
      ? await createCharge(s.organizationId, id, input.data, s.userId)
      : await resumeCharge(s.organizationId, id, input.data.chargeId, input.data.action === "resume" ? input.data.selectedCustomer : undefined),
  );
});

export const HEAD = billingRoute(
  async (s, _req: Request, ctx: Context) =>
    new Response(null, {
      status: (await target(s.organizationId, (await ctx.params).id))
        ? 200
        : 404,
    }),
);
