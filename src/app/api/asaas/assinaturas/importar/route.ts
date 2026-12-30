import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { billingRoute } from "@/server/asaas/access";
import { discoverSubscriptions } from "@/server/asaas/discover-subscriptions";
import {
  importHistory, importInput, importSubscriptions, searchImportContacts,
} from "@/server/asaas/import-subscriptions";

export const dynamic = "force-dynamic";
const query = z.union([
  z.strictObject({ history: z.literal("1") }),
  z.strictObject({ search: z.string().trim().min(2).max(120) }),
  z.strictObject({
    offset: z.coerce.number().int().min(0).max(10_000_000).default(0),
    invoiceNumber: z.string().trim().regex(/^\d{1,40}$/).optional(),
  }),
]);
const json = (data: unknown) =>
  Response.json(data, {headers: {"Cache-Control":"private, no-store"}});

export const GET = billingRoute(async (session, req: Request) => {
  if (!canUseModule(session, "finance", true))
    return apiError(403, "forbidden", "Seu perfil não permite importar assinaturas.");
  const parsed = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success)
    return apiError(422, "invalid", "Confira a pesquisa. Use pelo menos dois caracteres para contatos e apenas números para a fatura.");
  const params = parsed.data;
  if ("history" in params) return json({history: await importHistory(session)});
  if ("search" in params) return json({contacts: await searchImportContacts(session, params.search)});
  return json(await discoverSubscriptions(session, params.offset, params.invoiceNumber));
});

export const POST = billingRoute(async (session, req: Request) => {
  const parsed = await parseBody(req, importInput);
  if (!parsed.ok) return parsed.response;
  return json(await importSubscriptions(session, parsed.data));
});
