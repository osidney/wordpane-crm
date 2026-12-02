import { parseBody } from "@/lib/api";
import { billingRoute } from "@/server/asaas/access";
import {
  createCharge,
  resumeCharge,
  target,
  view,
} from "@/server/asaas/charges";
import { actionInput } from "@/server/asaas/types";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export const GET = billingRoute(async (s, _req: Request, ctx: Context) =>
  Response.json(await view(s.organizationId, (await ctx.params).id))
);
export const POST = billingRoute(async (s, req: Request, ctx: Context) => {
  const input = await parseBody(req, actionInput);
  if (!input.ok) return input.response;
  const { id } = await ctx.params;
  return Response.json(
    input.data.action === "create"
      ? await createCharge(s.organizationId, id, input.data)
      : await resumeCharge(s.organizationId, id, input.data.chargeId)
  );
});

export const HEAD = billingRoute(
  async (s, _req: Request, ctx: Context) =>
    new Response(null, {
      status: (await target(s.organizationId, (await ctx.params).id))
        ? 200
        : 404,
    })
);
