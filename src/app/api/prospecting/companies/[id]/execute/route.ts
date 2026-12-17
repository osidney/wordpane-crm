import {
  budgetSchema,
  history,
  changeBudget,
} from "@/server/prospecting/cadence-budget";
import { z } from "zod";
import { canUseModule } from "@/lib/auth/crm-access";
import { parseBody, apiError } from "@/lib/api";
import {
  companyRoute,
  invalidId,
  type CompanyParams,
} from "@/server/prospecting/company-http";
import {
  options,
  execute,
  execution,
} from "@/server/prospecting/cadence-execute";
import { MailboxError } from "@/server/mailbox/transport";
import { CampaignError } from "@/server/campaigns/service";
import { OutreachError } from "@/server/prospecting/recipient";
const route = companyRoute(async (session, req, { params }: CompanyParams) => {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return invalidId();
  if (!canUseModule(session, "prospecting", true))
    return apiError(403, "forbidden", "Sem permissão para executar a etapa.");
  if (req.method === "PATCH") {
    const body = await parseBody(req, budgetSchema);
    if (!body.ok) return body.response;
    return Response.json(await changeBudget(session, body.data));
  }
  const page = new URL(req.url).searchParams.get("history");
  if (req.method === "GET" && page !== null) {
    if (!/^[1-9]\d{0,5}$/.test(page)) return invalidId();
    return Response.json(await history(session, id, Number(page)), {
      headers: { "Cache-Control": "private, no-store" },
    });
  }
  if (req.method === "GET")
    return Response.json(await options(session, id), {
      headers: { "Cache-Control": "private, no-store" },
    });
  const body = await parseBody(req, execution);
  if (!body.ok) return body.response;
  try {
    return Response.json(await execute(session, id, body.data));
  } catch (err) {
    if (
      err instanceof MailboxError ||
      err instanceof OutreachError ||
      err instanceof CampaignError
    )
      return apiError(422, "cadence", err.message);
    throw err;
  }
});
export { route as PATCH, route as POST, route as GET };
