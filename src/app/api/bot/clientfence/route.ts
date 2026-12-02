import { z } from "zod";
import { eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import { parseBody, apiError } from "@/lib/api";
import { binding, service } from "@/server/clientfence/service";
import { publicInfo } from "@/server/clientfence/agent";
import { FenceError, call, row, invoiceLink } from "@/server/clientfence/api";
import { decryptSecret } from "@/lib/crypto";
const input = z.object({
  conversationId: z.string().min(1),
  tool: z
    .enum(["portal_account", "portal_invoice", "portal_public"])
    .optional(),
  action: z.enum([
    "catalog",
    "search_articles",
    "article",
    "orders",
    "invoices",
    "tickets",
    "invoice_link",
  ]),
  page: z.number().int().min(1).max(100000).default(1),
  query: z.string().trim().max(200).default(""),
  id: z.number().int().positive().optional(),
});
export async function POST(req: Request) {
  const denial = requireBotKey(req);
  if (denial) return denial;
  const b = await parseBody(req, input);
  if (!b.ok) return b.response;
  const org = await resolveInstanceOrg();
  if (!org) return new Response(null, { status: 404 });
  const { action, page, query, id, conversationId } = b.data;
  try {
    const api = await service(org),
      publicAction =
        action === "catalog" ||
        action === "search_articles" ||
        action === "article";
    const tool = publicAction
      ? "portal_public"
      : action === "invoice_link" ||
          (action === "invoices" && b.data.tool === "portal_invoice")
        ? "portal_invoice"
        : "portal_account";
    if (!api.conf.agentTools.includes(tool))
      throw new FenceError("Esta consulta está desativada para o agente.", 403);
    const c = schema.conversation,
      k = schema.contact,
      a = schema.agentProfile;
    const [contact] = await getDb()
      .select({ id: k.id, channel: c.channel })
      .from(c)
      .innerJoin(
        k,
        scoped(
          k.organizationId,
          org,
          eq(k.id, c.contactId),
          eq(k.aiPaused, false),
          isNull(k.archivedAt)
        )
      )
      .innerJoin(a, scoped(a.organizationId, org, eq(a.enabled, true)))
      .where(
        scoped(
          c.organizationId,
          org,
          eq(c.id, conversationId),
          eq(c.isTest, false),
          eq(c.archived, false),
          eq(c.aiEnabled, true),
          isNull(c.handoffAt)
        )
      );
    if (!contact)
      throw new FenceError("Atendimento indisponível para o agente.", 403);
    if ((action === "article" || action === "invoice_link") && !id)
      throw new FenceError("Selecione o registro antes de consultar.");
    if (publicAction)
      return Response.json(
        await publicInfo(api.conf.baseUrl, action, query, page, id)
      );
    const link = await binding(org, contact.id, api.conf.baseUrl);
    if (!link)
      throw new FenceError(
        "Peça à equipe para confirmar o vínculo desta conversa.",
        409
      );
    if (action === "invoice_link") {
      if (contact.channel !== "whatsapp")
        throw new FenceError(
          "Segunda via disponível no WhatsApp vinculado.",
          403
        );
      const r = row.parse(
        await call(
          { baseUrl: api.conf.baseUrl, key: decryptSecret(api.conf.apiKey) },
          "invoice/get",
          { id }
        )
      );
      const url =
        Number(r.client_id) === link.clientId && Number(r.id) === id
          ? invoiceLink(api.conf.baseUrl, r)
          : null;
      if (!url)
        throw new FenceError("Fatura indisponível para esta conversa.", 404);
      return Response.json({ url });
    }
    const result = await api.records(link.clientId, action, page);
    return Response.json({
      ...result,
      items: result.items.map(({ url, ...item }) => ({
        ...item,
        hasLink: Boolean(url),
      })),
    });
  } catch (e) {
    return apiError(
      e instanceof FenceError ? e.status : 502,
      "clientfence",
      e instanceof FenceError
        ? e.message
        : "Não foi possível consultar o portal agora."
    );
  }
}
