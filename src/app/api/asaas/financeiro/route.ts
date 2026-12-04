import { z } from "zod";
import { parseBody } from "@/lib/api";
import { billingRoute } from "@/server/asaas/access";
import { financeLedger, selectFinanceItem } from "@/server/asaas/finance";
import { environments } from "@/server/asaas/types";
export const dynamic = "force-dynamic";
export const GET = billingRoute(async (session) =>
  Response.json(await financeLedger(session.organizationId)),
);
export const POST = billingRoute(async (session, req: Request) => {
  const input = await parseBody(
    req,
    z.object({
      id: z
        .string()
        .trim()
        .regex(/^(sub|pay)_[A-Za-z0-9_-]{1,100}$/),
      environment: z.enum(environments),
      remove: z.boolean(),
    }),
  );
  if (!input.ok) return input.response;
  await selectFinanceItem(
    session.organizationId,
    input.data.environment,
    input.data.id,
    input.data.remove,
  );
  return Response.json({ ok: true });
});
