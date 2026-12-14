import { parseBody } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { asaasEnabled } from "@/server/asaas/access";
import { body, authorizedBilling } from "@/server/ai/authorized-billing";
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;
  if (!asaasEnabled()) return new Response(null, { status: 404 });
  const input = await parseBody(req, body);
  if (!input.ok) return input.response;
  const org = await resolveInstanceOrg();
  if (!org) return new Response(null, { status: 404 });
  return authorizedBilling(org, input.data);
}
