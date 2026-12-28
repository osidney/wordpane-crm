import { source } from "@/server/prospecting/apify-actors";
import { acquisitions } from "@/server/marketing/analytics/acquisition";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { z } from "zod";
import { apiError } from "@/lib/api";
import { listCompanies } from "@/server/prospecting/companies";
import { companyRoute } from "@/server/prospecting/company-http";

const query = z.object({
  source: source.optional(),
  first: z
    .literal("true")
    .transform(() => true)
    .optional(),
  listId: z.uuid().optional(),
  labelId: z.uuid().optional(),
  segment: z.uuid().optional(),
  foundOn: z.union([z.literal("today"), z.iso.date()]).optional(),
  missing: z
    .enum(["phone", "email", "website", "instagram", "whatsapp"])
    .optional(),
  q: z.string().trim().max(180).optional(),
  dueToday: z
    .literal("true")
    .transform(() => true)
    .optional(),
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
  if (
    (input.data.segment || input.data.labelId) &&
    (!canUseModule(session, "contacts") || needsConversationFilter(session))
  )
    return apiError(
      403,
      "permission",
      "Este filtro requer acesso a todos os contatos.",
    );
  const data = await listCompanies(session.organizationId, input.data);
  if (
    !canUseModule(session, "pipeline") ||
    !canUseModule(session, "contacts") ||
    needsConversationFilter(session)
  )
    return Response.json(data);
  const origins = await acquisitions(
    session,
    data.items.flatMap((x) => (x.leadId && x.contactId ? [x.contactId] : [])),
  );
  return Response.json({
    ...data,
    items: data.items.map((x) => {
      const origin =
        x.leadId && x.contactId ? origins.get(x.contactId) : undefined;
      return origin?.kind === "ad" && origin.prospect
        ? { ...x, acquisition: origin }
        : x;
    }),
  });
});
