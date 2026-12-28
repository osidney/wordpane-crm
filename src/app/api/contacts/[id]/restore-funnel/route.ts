import { and, eq, isNotNull } from "drizzle-orm";
import { apiError, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { mismoOrigen } from "@/server/oauth/puerta";
import { publish } from "@/server/events/bus";

export const POST = withAuth(async (session, request: Request, ctx: { params: Promise<{ id: string }> }) => {
  if (!mismoOrigen(request) || request.headers.get("sec-fetch-site") === "cross-site") {
    return apiError(403, "origin", "Origem inválida.");
  }
  const { id } = await ctx.params;
  const db = getDb();
  const owner = and(eq(schema.lead.organizationId, session.organizationId), eq(schema.lead.isPrimary, true), eq(schema.lead.contactId, id));
  const [lead] = await db.update(schema.lead)
    .set({ removedFromFunnelAt: null, updatedAt: new Date() })
    .where(and(owner, isNotNull(schema.lead.removedFromFunnelAt)))
    .returning({ id: schema.lead.id });
  if (!lead) {
    const [existing] = await db.select({ id: schema.lead.id }).from(schema.lead).where(owner).limit(1);
    if (!existing) return apiError(404, "not_found", "Negociação não encontrada.");
    return Response.json({ lead: existing });
  }
  publish(session.organizationId, { type: "lead.created", data: {} });
  const conversations = await db.select({ id: schema.conversation.id }).from(schema.conversation)
    .where(and(eq(schema.conversation.organizationId, session.organizationId), eq(schema.conversation.contactId, id)));
  for (const conversation of conversations) {
    publish(session.organizationId, { type: "conversation.updated", data: { conversation } });
  }
  return Response.json({ lead });
});
