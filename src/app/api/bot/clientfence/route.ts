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
import { offer, availableProducts } from "@/server/clientfence/workflows";
import { getSql } from "@/lib/db";
const input = z.object({
  conversationId: z.string().min(1),
  tool: z
    .enum([
      "portal_account",
      "portal_invoice",
      "portal_public",
      "portal_sales",
      "portal_resolution",
    ])
    .optional(),
  action: z.enum([
    "products",
    "quote",
    "check_resolution",
    "catalog",
    "search_articles",
    "article",
    "orders",
    "invoices",
    "tickets",
    "invoice_link",
  ]),
  page: z.number().int().min(1).max(100000).default(1),
  period: z
    .string()
    .regex(/^[1-9][0-9]{0,2}[DWMY]$/)
    .optional(),
  domain: z
    .string()
    .max(253)
    .regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i)
    .optional(),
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
    const sale = action === "products" || action === "quote";
    const survey = action === "check_resolution";
    if (
      sale
        ? !api.conf.saleProducts.length
        : survey
          ? !api.conf.helpdeskId || api.conf.resolutionDelayMinutes === null
          : !api.conf.agentTools.includes(tool)
    )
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
          isNull(k.archivedAt),
        ),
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
          isNull(c.handoffAt),
        ),
      );
    if (!contact)
      throw new FenceError("Atendimento indisponível para o agente.", 403);
    if ((action === "article" || action === "invoice_link") && !id)
      throw new FenceError("Selecione o registro antes de consultar.");
    if (sale || survey) {
      if (contact.channel !== "whatsapp")
        throw new FenceError("Disponível apenas no WhatsApp.", 403);
      if (survey) {
        await getSql()`update portal_case p set state='ask'
          from conversation c where c.id=p.conversation_id and c.organization_id=${org}
            and p.conversation_id=${conversationId} and p.base_url=${api.conf.baseUrl}
            and p.state='waiting' and not p.asked and p.finished is null
            and c.assignee_id is null and c.ai_enabled and c.handoff_at is null and not c.archived
            and (c.last_team_out_at is null or c.last_team_out_at < p.started)`;
        return Response.json({ ok: true });
      }
      if (action === "products")
        return Response.json(
          await availableProducts(
            api.conf.baseUrl,
            api.conf.saleProducts,
            page,
          ),
        );
      if (!id) throw new FenceError("Selecione um produto.");
      return Response.json(
        await offer(org, conversationId, contact.id, {
          id,
          period: b.data.period,
          domain: b.data.domain,
        }),
      );
    }
    if (publicAction)
      return Response.json(
        await publicInfo(api.conf.baseUrl, action, query, page, id),
      );
    const link = await binding(org, contact.id, api.conf.baseUrl);
    if (!link)
      throw new FenceError(
        "Peça à equipe para confirmar o vínculo desta conversa.",
        409,
      );
    if (action === "invoice_link") {
      if (contact.channel !== "whatsapp")
        throw new FenceError(
          "Segunda via disponível no WhatsApp vinculado.",
          403,
        );
      const r = row.parse(
        await call(
          { baseUrl: api.conf.baseUrl, key: decryptSecret(api.conf.apiKey) },
          "invoice/get",
          { id },
        ),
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
        : "Não foi possível consultar o portal agora.",
    );
  }
}
