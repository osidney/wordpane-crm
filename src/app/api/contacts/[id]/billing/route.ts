import { billingRoute } from "@/server/asaas/access";
import {
  checkContact,
  collectionLink,
  readProfile,
  saveProfile,
} from "@/server/asaas/profile";
import { billingDetails } from "@/lib/billing-profile";
import { parseBody } from "@/lib/api";
type Context = { params: Promise<{ id: string }> };
export const GET = billingRoute(async (s, _req: Request, ctx: Context) => {
  const { id } = await ctx.params;
  await checkContact(s.organizationId, id);
  return Response.json(
    { profile: await readProfile(s.organizationId, id) },
    { headers: { "Cache-Control": "no-store" } },
  );
});
export const PUT = billingRoute(async (s, req: Request, ctx: Context) => {
  const body = await parseBody(req, billingDetails);
  if (!body.ok) return body.response;
  await saveProfile(s.organizationId, (await ctx.params).id, body.data);
  return Response.json({ saved: true });
});
export const POST = billingRoute(async (s, _req: Request, ctx: Context) =>
  Response.json({
    url: await collectionLink(s.organizationId, (await ctx.params).id),
  }),
);
