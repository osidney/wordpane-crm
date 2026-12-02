import { parseBody } from "@/lib/api";
import {
  billingRoute,
  connection,
  saveConnection,
  webhookUrl,
} from "@/server/asaas/access";
import { settingsInput } from "@/server/asaas/types";
export const dynamic = "force-dynamic";
export const GET = billingRoute(async (s, _req: Request) => {
  const row = await connection(s.organizationId);
  return Response.json({
    environment: row?.environment ?? null,
    webhooks: {
      production: webhookUrl(s.organizationId, "production"),
      sandbox: webhookUrl(s.organizationId, "sandbox"),
    },
  });
});
export const PUT = billingRoute(async (s, req: Request) => {
  const input = await parseBody(req, settingsInput);
  if (!input.ok) return input.response;
  await saveConnection(s.organizationId, input.data);
  return Response.json({ environment: input.data.environment });
});
