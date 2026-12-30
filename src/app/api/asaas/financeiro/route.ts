import { z } from "zod";
import { parseBody } from "@/lib/api";
import { billingRoute } from "@/server/asaas/access";
import { financeLedger, previewFinanceItem, selectFinanceItem } from "@/server/asaas/finance";
import { environments } from "@/server/asaas/types";
export const dynamic = "force-dynamic";
export const GET = billingRoute(async (session) =>
  Response.json(await financeLedger(session)),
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
    }).and(z.union([
      z.object({ preview: z.literal(true), remove: z.literal(false).optional() }),
      z.object({ preview: z.literal(false).optional(), remove: z.boolean() }),
    ])),
  );
  if (!input.ok) return input.response;
  if (input.data.preview)
    return Response.json(await previewFinanceItem(session.organizationId, input.data.environment, input.data.id));
  await selectFinanceItem(
    session.organizationId,
    input.data.environment,
    input.data.id,
    input.data.remove,
  );
  return Response.json({ ok: true });
});
