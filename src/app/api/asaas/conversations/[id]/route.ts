import { and, desc, eq, isNull, notLike } from "drizzle-orm";
import { z } from "zod";
import { scoped } from "@/lib/db/tenant";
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
  const requested = z.string().trim().min(1).max(128).nullable().safeParse(new URL(req.url).searchParams.get("leadId"));
  if (!requested.success) return apiError(422, "invalid", "Negociação inválida.");
  const [row] = await db.select({ contactId: c.id })
    .from(v)
    .innerJoin(c, and(eq(c.id, v.contactId), eq(c.organizationId, org),
      eq(c.channel, "whatsapp"), notLike(c.waIdentity, "%@g.us"), isNull(c.archivedAt)))
    .where(scoped(v.organizationId, org, eq(v.id, id), eq(v.isTest, false), eq(v.channel, "whatsapp")))
    .limit(1);
  if (!row || !await canReadContact(s, row.contactId)) return unavailable();

  // Manter o histórico financeiro de cartões removidos sem reabri-los.
  const read = async (tx: Pick<typeof db, "select">) => tx.select({
    id: l.id, title: l.dealTitle, cycle: l.dealCycle, removed: l.removedFromFunnelAt,
  }).from(l).where(scoped(l.organizationId, org, eq(l.contactId, row.contactId)))
    .orderBy(desc(l.isPrimary), desc(l.createdAt), l.id);

  const result = create ? await db.transaction(async tx => {
    const [locked] = await tx.select({ id: c.id }).from(c)
      .where(scoped(c.organizationId, org, eq(c.id, row.contactId), isNull(c.archivedAt))).for("update");
    if (!locked) return null;
    const leads = await read(tx);
    if (leads.length || requested.data) return { leads, created: false };
    const created = await createLeadForContact({
      organizationId: org, contactId: row.contactId, source: "dueno", actorUserId: s.userId,
    }, tx);
    return { leads: await read(tx), created: !!created };
  }) : { leads: await read(db), created: false };
  if (!result) return unavailable();
  if (result.created) publish(org, { type: "lead.created", data: {} });
  const { leads } = result;
  if (requested.data && !leads.some(item => item.id === requested.data)) return unavailable();
  if (create && !leads.length) return apiError(422, "no_stage", "Crie uma etapa aberta no funil de vendas para continuar.");
  if (create && leads.length > 1 && !requested.data)
    return apiError(409, "choose_lead", "Reabra as cobranças para escolher a negociação.");
  const leadId = requested.data ?? (leads.length === 1 ? leads[0]!.id : null);
  const choices = leads.map(item => ({
    id: item.id, title: canUseModule(s, "pipeline") ? item.title : null,
    cycle: item.cycle, removed: !!item.removed,
  }));
  return Response.json({ ...row, leadId, choices, canCreate: canCreate && !leads.length }, {
    headers: { "Cache-Control": "private, no-store" },
  });
});

export { resolveBilling as GET, resolveBilling as POST };
