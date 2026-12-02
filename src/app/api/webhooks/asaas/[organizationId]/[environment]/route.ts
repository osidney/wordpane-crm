import { asaasWebhook } from "@/server/asaas/webhook";
export const dynamic = "force-dynamic";
export async function POST(
  req: Request,
  ctx: { params: Promise<{ organizationId: string; environment: string }> }
) {
  const { organizationId, environment } = await ctx.params;
  return asaasWebhook(req, organizationId, environment);
}
