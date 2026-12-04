import { apiError, parseBody } from "@/lib/api";
import { billingRoute } from "@/server/asaas/access";
import { prepareTaskCharge, view } from "@/server/asaas/charges";
import { offerTerms } from "@/server/asaas/types";
import { tasksEnabled } from "@/server/tasks/access";
import { z } from "zod";

type Context = { params: Promise<{ leadId: string }> };
const payload = offerTerms
  .extend({ profileVersion: z.string().length(64), reviewed: z.literal(true) })
  .strict();
export const GET = billingRoute(
  async (session, _req: Request, ctx: Context) => {
    if (!(await tasksEnabled(session.organizationId)))
      return apiError(404, "disabled", "Ative o módulo de tarefas.");
    const data = await view(session.organizationId, (await ctx.params).leadId);
    return Response.json(
      {
        environment: data.environment,
        profile: data.profile,
        amountCents: data.lead.amountCents,
        contactId: data.lead.contactId,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  },
);
export const POST = billingRoute(
  async (session, req: Request, ctx: Context) => {
    if (!(await tasksEnabled(session.organizationId)))
      return apiError(404, "disabled", "Ative o módulo de tarefas.");
    const input = await parseBody(req, payload);
    if (!input.ok) return input.response;
    return Response.json(
      await prepareTaskCharge(
        session.organizationId,
        (await ctx.params).leadId,
        input.data,
        session.userId,
      ),
    );
  },
);
