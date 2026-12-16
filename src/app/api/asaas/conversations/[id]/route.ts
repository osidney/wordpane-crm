import { and, eq, isNull, notLike } from "drizzle-orm";
import { apiError } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { getDb, schema } from "@/lib/db";
import { canReadContact, canReadConversation } from "@/server/access/scope";
import { billingRoute } from "@/server/asaas/access";
import { publish } from "@/server/events/bus";
import { createLeadForContact } from "@/server/inbox/lead-activity";
import { mismoOrigen } from "@/server/oauth/puerta";

type Context = { params: Promise<{ id: string }> };

const resolveBilling = billingRoute(async (s, req: Request, ctx: Context) => {
  const { id } = await ctx.params;
  const org = s.organizationId;
  const create = req.method === "POST";
  const canCreate = canUseModule(s, "pipeline", true) && canUseModule(s, "finance", true);
  if (create && (!canCreate || !mismoOrigen(req)))
    return apiError(403, "permission", "Sem permissão para criar a negociação.");
  const unavailable = () => apiError(404, "unavailable", "Conversa indisponível.");
  if (!canUseModule(s, "inbox") || !await canReadConversation(s, id)) return unavailable();
  const { conversation: v, lead: l, contact: c } = schema;
  const db = getDb();
  const [row] = await db.select({ contactId: c.id, leadId: l.id })
    .from(v)
    .innerJoin(c, and(eq(c.id, v.contactId), eq(c.organizationId, org),
      eq(c.channel, "whatsapp"), notLike(c.waIdentity, "%@g.us"), isNull(c.archivedAt)))
    .leftJoin(l, and(eq(l.contactId, c.id), eq(l.organizationId, org)))
    .where(and(eq(v.id, id), eq(v.organizationId, org), eq(v.isTest, false), eq(v.channel, "whatsapp")))
    .limit(1);
  if (!row || !await canReadContact(s, row.contactId)) return unavailable();

  // A negociação removida mantém o histórico financeiro sem voltar ao funil de vendas.
  if (!create || row.leadId) return Response.json({ ...row, canCreate });
  const created = await db.transaction(tx => createLeadForContact({
    organizationId: org, contactId: row.contactId, source: "dueno", actorUserId: s.userId,
  }, tx));
  if (created) publish(org, { type: "lead.created", data: {} });
  const lead = created ?? (await db.select({ id: l.id }).from(l)
    .where(and(eq(l.organizationId, org), eq(l.contactId, row.contactId))).limit(1))[0];
  if (!lead) return apiError(422, "no_stage", "Crie uma etapa aberta no funil de vendas para continuar.");
  return Response.json({ ...row, leadId: lead.id, canCreate });
});

export { resolveBilling as GET, resolveBilling as POST };
