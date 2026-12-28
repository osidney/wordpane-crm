import { conSesion } from "@/server/http/compartido";
import { mismoOrigen } from "@/server/oauth/puerta";
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { publish } from "@/server/events/bus";
import { moveLeadToStage } from "@/server/leads/stage-history";
import { dealDetailsSchema } from "@/lib/pipeline-deals";
import { getBranding } from "@/server/branding";


type Params = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  /**
   * Opcionales desde que el lead tiene monto: capturar dinero es un gesto
   * distinto de mover la tarjeta, y exigir la etapa para guardar un importe
   * obligaría al cliente a reenviar dónde estaba —con el riesgo de moverlo sin
   * querer si el tablero venía desfasado—. Sin `stageId` no se mueve nada.
   */
  deal: dealDetailsSchema.optional(),
  transfer:z.boolean().optional(),
  stageId: z.string().min(1).optional(),
  position: z.number().int().min(0).optional(),
  /**
   * Obligatorio al ENTRAR a una etapa perdida. No se valida aquí sino en la
   * puerta: la regla es del dominio, no de esta ruta, y hay más caminos que
   * mueven tarjetas.
   */
  lossReason: z
    .enum([
      "precio",
      "no_es_perfil",
      "sin_presupuesto",
      "eligio_otro",
      "nunca_contesto",
      "otro",
    ])
    .optional(),
  lossNote: z.string().max(500).optional(),
  /**
   * Monto en centavos enteros. `null` explícito lo borra; ausente lo deja como
   * estaba — capturar el monto y mover la tarjeta son dos gestos distintos y
   * uno no debe pisar al otro.
   */
  amountCents: z.number().int().min(0).max(1_000_000_000_00).nullable().optional(),
  currency: z.string().length(3).nullable().optional(),
  /** `null` explícito la quita; ausente la deja como estaba. */
  priority: z.enum(["alta", "media", "baja"]).nullable().optional(),
});

export const PATCH = conSesion(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const body = await parseBody(req, patchSchema);
  if (!body.ok) return body.response;

  // El monto viaja en el MISMO update que el movimiento: capturarlo mientras
  // se arrastra la tarjeta no debe costar dos viajes ni dejar un estado a
  // medias si el segundo falla.
  const extra: Record<string, unknown> = {};
  if (body.data.deal) {
    if (!mismoOrigen(req) || req.headers.get("sec-fetch-site") === "cross-site")
      return apiError(403, "origin", "Origem inválida.");
    const { dealOwnerId } = body.data.deal;
    if (dealOwnerId) {
      const { member } = schema;
      const [owner] = await getDb().select({ id: member.id }).from(member)
        .where(scoped(member.organizationId, session.organizationId, eq(member.id, dealOwnerId), eq(member.teamInvitationPending, false))).limit(1);
      if (!owner) return apiError(422, "owner", "Responsável indisponível.");
    }
    Object.assign(extra, body.data.deal);
  }
  if (body.data.amountCents !== undefined) {
    extra.amountCents = body.data.amountCents;
    // Sin monto no hay moneda que guardar: dejarla apuntando a un importe
    // borrado haría que el tablero contara un lead que ya no tiene número.
    extra.currency =
      body.data.amountCents === null
        ? null
        : (body.data.currency ?? (await getBranding(session.organizationId)).currency);
  }

  if (body.data.priority !== undefined) {
    extra.priority = body.data.priority;
    // La fecha acompaña al valor: sirve para saber si la decisión es de hoy o
    // de hace tres semanas, que es lo que vuelve útil mirarla.
    extra.priorityUpdatedAt = body.data.priority === null ? null : new Date();
  }

  // Sin etapa: solo se actualizan los campos del lead. No pasa por la puerta
  // de la bitácora porque no hay movimiento que registrar — y el guardarraíl
  // sigue contento: aquí jamás se escribe `stageId`.
  if (!body.data.stageId) {
    if (Object.keys(extra).length === 0) {
      return apiError(422, "nothing_to_update", "Não há nada a atualizar");
    }
    const db = getDb();
    const updated = await db
      .update(schema.lead)
      .set({ ...extra, updatedAt: new Date() })
      .where(
        scoped(
          schema.lead.organizationId,
          session.organizationId,
          isNull(schema.lead.removedFromFunnelAt),
          eq(schema.lead.id, id)
        )
      )
      .returning();
    if (!updated[0]) return apiError(404, "not_found", "Oferta não encontrada");
    if (body.data.deal) publish(session.organizationId, { type: "pipeline.updated", data: {} });
    return Response.json({ lead: updated[0] });
  }

  const res = await moveLeadToStage({
    organizationId: session.organizationId,
    leadId: id,
    toStageId: body.data.stageId,
    transfer:body.data.transfer,
    position: body.data.position,
    actorUserId: session.userId,
    source: "dueno",
    lossReason: body.data.lossReason ?? null,
    lossNote: body.data.lossNote ?? null,
    extra,
  });

  if (!res.ok) {
    if (res.reason === "lead_not_found") {
      return apiError(404, "not_found", "Oferta não encontrada");
    }
    if (res.reason === "stage_not_found") {
      return apiError(422, "invalid_stage", "Etapa inexistente");
    }
    // El tablero abre su diálogo con este código: perder un trato sin decir
    // por qué deja el embudo sin la mitad que importa.
    return apiError(
      422,
      "loss_reason_required",
      "Falta o motivo da perda"
    );
  }

  const db = getDb();
  // Notifica a la bandeja para que la etapa se refleje en vivo (panel de
  // detalles y punto de etapa de la lista) sin recargar.
  const convRows = await db
    .select({ id: schema.conversation.id })
    .from(schema.conversation)
    .where(
      and(
        eq(schema.conversation.organizationId, session.organizationId),
        eq(schema.conversation.contactId, res.lead.contactId),
        eq(schema.conversation.isTest, false)
      )
    )
    .limit(1);
  if (convRows[0]) {
    publish(session.organizationId, {
      type: "conversation.updated",
      data: { conversation: { id: convRows[0].id } },
    });
  }

  return Response.json({ lead: res.lead });
});

// A negociação mantém o identificador usado por faturas e pelo histórico.
export const DELETE = conSesion(async (session, req: Request, ctx: Params) => {
  if (!mismoOrigen(req) || req.headers.get("sec-fetch-site") === "cross-site") {
    return apiError(403, "origin", "Origem inválida.");
  }
  const { id } = await ctx.params;
  const org = session.organizationId;
  const { lead, conversation } = schema;
  const db = getDb();
  const result = await db.transaction(async tx => {
    const scope = scoped(lead.organizationId, org, eq(lead.id, id));
    const [offer] = await tx.select({ contactId: lead.contactId, removedAt: lead.removedFromFunnelAt })
      .from(lead).where(scope).for("update");
    if (!offer) return null;
    if (offer.removedAt) return [];
    const now = new Date();
    await tx.update(lead).set({
      removedFromFunnelAt: now, updatedAt: now,
      nextAction: null, nextDue: null, nextOwner: null, reminderSeenVersion: null,
      nextVersion: sql`${lead.nextVersion} + 1`,
    }).where(scope);
    const pending = schema.leadPendingAction;
    await tx.delete(pending).where(scoped(pending.organizationId, org, eq(pending.leadId, id)));
    return tx.select({ id: conversation.id }).from(conversation)
      .where(scoped(conversation.organizationId, org, eq(conversation.contactId, offer.contactId), eq(conversation.isTest, false)));
  });
  if (!result) return apiError(404, "not_found", "Negociação não encontrada.");
  for (const chat of result) {
    publish(org, { type: "conversation.updated", data: { conversation: { id: chat.id } } });
  }
  return Response.json({ removed: true });
});
