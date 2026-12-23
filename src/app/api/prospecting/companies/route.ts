import { z } from "zod";
import { apiError } from "@/lib/api";
import { listCompanies } from "@/server/prospecting/companies";
import { companyRoute } from "@/server/prospecting/company-http";

const query = z.object({
  foundOn: z.union([z.literal("today"), z.iso.date()]).optional(),
  missing: z
    .enum(["phone", "email", "website", "instagram", "whatsapp"])
    .optional(),
  q: z.string().trim().max(180).optional(),
  dueToday: z.literal("true").transform(() => true).optional(),
  status: z.enum(["new", "qualified", "discarded"]).optional(),
  removed: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  searchId: z.uuid().optional(),
  service: z.string().trim().max(250).optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});
export const GET = companyRoute(async (session, req) => {
  const input = query.safeParse(
    Object.fromEntries(
      [...new URL(req.url).searchParams].filter(([, v]) => v.trim()),
    ),
  );
  if (!input.success)
    return apiError(422, "invalid_query", "Confira os filtros de prospecção.");
  return Response.json(await listCompanies(session.organizationId, input.data));
});
