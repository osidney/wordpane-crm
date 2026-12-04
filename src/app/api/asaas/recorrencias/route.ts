import { z } from "zod";
import { billingRoute } from "@/server/asaas/access";
import { parseBody, apiError } from "@/lib/api";
import { environments } from "@/server/asaas/types";
import {
  dashboard,
  endSubscription,
  checkPending,
  createSubscription,
  createTerms,
  invoices,
  manualInvoice,
} from "@/server/asaas/subscriptions";
export const dynamic = "force-dynamic";
export const GET = billingRoute(async (s, req: Request) => {
  const query = new URL(req.url).searchParams;
  if (!query.has("id")) return Response.json(await dashboard(s.organizationId));
  const params = z
    .object({
      id: z.string().regex(/^sub_[a-zA-Z0-9_-]+$/),
      environment: z.enum(environments),
      offset: z.coerce.number().int().min(0).default(0),
    })
    .safeParse(Object.fromEntries(query));
  if (!params.success) return apiError(422, "invalid", "Consulta inválida.");
  return Response.json(
    await invoices(
      s.organizationId,
      params.data.environment,
      params.data.id,
      params.data.offset,
    ),
  );
});
export const POST = billingRoute(async (s, req: Request) => {
  const input = await parseBody(
    req,
    z.union([
      createTerms,
      z.object({
        action: z.literal("reenviar"),
        environment: z.enum(environments),
        id: z.string().regex(/^sub_[a-zA-Z0-9_-]+$/),
        payment: z.string().regex(/^pay_[a-zA-Z0-9_-]+$/),
        delivery: z
          .object({
            conversation: z.string().min(1).max(160),
            attempt: z.string().uuid(),
          })
          .optional(),
      }),
      z.object({
        action: z.literal("encerrar"),
        id: z.string().regex(/^sub_[a-zA-Z0-9_-]+$/),
        environment: z.enum(environments),
      }),
      z.object({
        action: z.literal("consultar"),
        id: z.string().uuid(),
        environment: z.enum(environments),
      }),
    ]),
  );
  if (!input.ok) return input.response;
  if ("action" in input.data && input.data.action === "reenviar")
    return Response.json(
      await manualInvoice(
        s.organizationId,
        input.data.environment,
        input.data.id,
        input.data.payment,
        input.data.delivery,
      ),
    );
  if ("action" in input.data && input.data.action === "encerrar")
    return Response.json(
      await endSubscription(
        s.organizationId,
        input.data.environment,
        input.data.id,
      ),
    );
  return Response.json(
    "action" in input.data
      ? await checkPending(
          s.organizationId,
          input.data.environment,
          input.data.id,
        )
      : await createSubscription(s.organizationId, input.data),
  );
});
