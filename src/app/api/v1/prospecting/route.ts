import { z } from "zod";
import { apiError } from "@/lib/api";
import { withApiKey } from "@/server/api-v1/handler";
import { prospectingEnabled } from "@/server/prospecting/access";
import { listCompanies } from "@/server/prospecting/companies";

export const GET = withApiKey("read", async (session, req: Request) => {
  if (!await prospectingEnabled(session.organizationId)) return apiError(404, "disabled", "Ative o módulo de prospecção.");
  const result = z.object({
    q: z.string().trim().max(180).optional(),
    status: z.enum(["new", "qualified", "discarded"]).optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
  }).safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!result.success) return apiError(422, "filter", "Confira os filtros de prospecção.");
  const companies = await listCompanies(session.organizationId, result.data);
  return Response.json(companies, { headers: { "Cache-Control": "private, no-store" } });
});
