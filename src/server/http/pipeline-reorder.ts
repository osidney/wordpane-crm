import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { contactScope } from "@/server/access/scope";
import { publish } from "@/server/events/bus";
import { boardLeadOrder } from "@/server/leads/board-order";
import { mismoOrigen } from "@/server/oauth/puerta";
import { conSesion } from "@/server/http/compartido";

const reorderSchema = z.object({
  leadId: z.string().min(1),
  targetId: z.string().min(1),
  placement: z.enum(["before", "after"]),
}).refine((body) => body.leadId !== body.targetId, {
  path: ["targetId"],
  message: "Escolha outra negociação como referência.",
});

type Params = { params: Promise<{ id: string }> };

export const POST = conSesion(async (session, req: Request, ctx: Params) => {
  if (!mismoOrigen(req) || req.headers.get("sec-fetch-site") === "cross-site") {
    return apiError(403, "origin", "Origem inválida.");
  }
  const { id: stageId } = await ctx.params;
  const body = await parseBody(req, reorderSchema);
  if (!body.ok) return body.response;

  const { leadId, targetId, placement } = body.data;
  const org = session.organizationId;
  const { lead, contact } = schema;
  const column = scoped(lead.organizationId, org, eq(lead.stageId, stageId), isNull(lead.removedFromFunnelAt));

  const reordered = await getDb().transaction(async (tx) => {
    // Serializa a leitura da ordem quando duas pessoas editam a mesma coluna.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${org + ":pipeline-order:" + stageId}, 0))`);

    const cards = await tx.select({ id: lead.id }).from(lead)
      .where(column).orderBy(...boardLeadOrder).for("update");

    const visible = await tx.select({ id: lead.id }).from(lead)
      .innerJoin(contact, and(eq(contact.id, lead.contactId), eq(contact.organizationId, lead.organizationId)))
      .where(and(column, inArray(lead.id, [leadId, targetId]), contactScope(session)));
    if (visible.length !== 2) return null;

    const order = cards.map((card) => card.id);
    const originalIndex = order.indexOf(leadId);
    const targetIndex = order.indexOf(targetId);
    if (originalIndex < 0 || targetIndex < 0) return null;
    const index = targetIndex + Number(placement === "after") - Number(originalIndex < targetIndex);
    if (index === originalIndex) return false;

    order.splice(originalIndex, 1);
    order.splice(index, 0, leadId);
    // A ordem usa a coluna inteira, inclusive cartões ocultos por filtros.
    // A única escrita é a posição, sem gerar novos eventos comerciais.
    await tx.execute(sql`
      update ${lead} set position = (ordered.ordinality - 1)::int
      from jsonb_array_elements_text(${JSON.stringify(order)}::jsonb)
        with ordinality as ordered(id, ordinality)
      where ${column} and ${lead.id} = ordered.id
        and ${lead.position} <> (ordered.ordinality - 1)::int
    `);
    return true;
  });

  if (reordered === null) return apiError(404, "not_found", "Negociação indisponível nesta etapa.");
  if (reordered) publish(org, { type: "pipeline.updated", data: {} });
  return Response.json({ reordered });
});
