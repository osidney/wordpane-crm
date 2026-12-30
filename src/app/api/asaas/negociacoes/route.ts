import { desc, eq, isNull, sql } from "drizzle-orm";
import { apiError } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { contactScope } from "@/server/access/scope";
import { notLabContact } from "@/server/analytics/shared";
import { billingRoute } from "@/server/asaas/access";

// A cobrança usa a negociação escolhida, inclusive quando o contato tem vários serviços.
export const GET = billingRoute(async (s, req: Request) => {
  if (!canUseModule(s, "finance", true))
    return apiError(403, "forbidden", "Você precisa de permissão para criar cobranças.");
  const q = new URL(req.url).searchParams.get("q")?.trim().slice(0, 100) || "";
  const { lead, contact } = schema;
  const rows = await getDb()
    .select({
      id: lead.id,
      name: contact.name,
      title: lead.dealTitle,
      service: lead.serviceName,
      phone: contact.phone,
      amount: lead.amountCents,
      currency: lead.currency,
    })
    .from(lead)
    .innerJoin(
      contact,
      scoped(
        contact.organizationId,
        s.organizationId,
        eq(lead.contactId, contact.id),
        eq(contact.channel, "whatsapp"),
        isNull(contact.archivedAt),
        notLabContact(contact.id),
        contactScope(s),
      ),
    )
    .where(
      scoped(
        lead.organizationId,
        s.organizationId,
        isNull(lead.removedFromFunnelAt),
        q
          ? sql`strpos(lower(concat_ws(' ', ${contact.name}, ${contact.phone}, ${lead.dealTitle}, ${lead.serviceName})), lower(${q})) > 0`
          : undefined,
      ),
    )
    .orderBy(desc(lead.updatedAt), lead.id)
    .limit(25);
  return Response.json({ rows }, { headers: { "Cache-Control": "private, no-store" } });
});
