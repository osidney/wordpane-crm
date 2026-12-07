import { and, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { publish } from "@/server/events/bus";
import { anotarSalidaDelEquipo } from "@/server/inbox/reactivacion";

/**
 * 068 — Una persona del negocio contestó: la IA se hace a un lado.
 *
 * Da igual por dónde contestó: desde la app del teléfono (llega como eco de
 * coexistencia) o desde la Bandeja del CRM. Antes solo el eco pausaba, así que
 * si el dueño escribía desde la Bandeja y el cliente volvía a escribir, el
 * cerebro contestaba encima de una conversación que ya llevaba una persona.
 *
 * Idempotente y atómica: solo actúa si no hay handoff. Si el agente ya había
 * escalado, o la conversación ya estaba en pausa, se respeta su motivo.
 *
 * Devuelve true si esta llamada fue la que pausó.
 */
export async function pausarIaPorRespuestaManual(
  organizationId: string,
  conversationId: string,
  /** 076 — Cuándo escribió la persona (el eco trae la hora de Meta). */
  at: Date = new Date()
): Promise<boolean> {
  // 076: la hora de la persona se anota SIEMPRE, también si la IA ya estaba
  // en pausa: es lo que decide cuándo puede volver (`reactivacion.ts`).
  await anotarSalidaDelEquipo(organizationId, conversationId, at);
  const ahora = new Date();
  const paused = await getDb()
    .update(schema.conversation)
    .set({
      aiEnabled: false,
      handoffAt: ahora,
      handoffReason: "manual_reply",
      updatedAt: ahora,
    })
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, conversationId),
        isNull(schema.conversation.handoffAt),
        // 076: una pausa indefinida del panel ya es «la lleva una persona», y
        // abrir un traspaso encima haría que la IA volviera a las N horas.
        or(eq(schema.conversation.aiEnabled, true), isNotNull(schema.conversation.aiPausedUntil))
      )
    )
    .returning({ id: schema.conversation.id });
  if (!paused[0]) return false;
  console.log(
    `[caixa de entrada] resposta da equipe em ${conversationId}: IA pausada (manual_reply)`
  );
  return true;
}

export async function resumeConversationAfterManualSend(
  organizationId: string,
  conversationId: string,
  userId: string,
) {
  const { conversation, member } = schema;
  try {
    const [updated] = await getDb()
      .update(conversation)
      .set({
        archived: false,
        assigneeId: sql`coalesce(${conversation.assigneeId}, ${member.id})`,
        updatedAt: new Date(),
      })
      .from(member)
      .where(and(
        eq(conversation.organizationId, organizationId),
        eq(conversation.id, conversationId),
        eq(conversation.isTest, false),
        or(eq(conversation.archived, true), isNull(conversation.assigneeId)),
        eq(member.organizationId, organizationId),
        eq(member.userId, userId),
      ))
      .returning({ id: conversation.id });
    if (updated) publish(organizationId, { type: "assignment.changed", data: { email: false } });
  } catch (error) {
    console.error(
      `[caixa de entrada] não foi possível retomar ${conversationId} após o envio`,
      error instanceof Error ? error.message : error,
    );
  }
}

/**
 * Lo mismo, tras un envío desde la Bandeja que sí salió. Además avisa a las
 * pantallas abiertas para que el panel muestre la pausa sin recargar.
 *
 * Nunca tumba el envío: el mensaje ya se mandó, y un fallo al pausar solo
 * queda en el log.
 */
export async function pausarIaTrasEnvioDeLaBandeja(
  organizationId: string,
  conversationId: string,
  userId?: string,
  messageId?: string,
): Promise<void> {
  if (userId && messageId) {
    const { message, member } = schema;
    try {
      await getDb().update(message).set({ feedbackOperatorId: member.id }).from(member)
        .where(and(eq(message.id, messageId), eq(message.organizationId, organizationId),
          eq(message.conversationId, conversationId), eq(message.direction, "out"),
          eq(member.organizationId, organizationId), eq(member.userId, userId)));
    } catch {
      console.warn("[avaliações] não foi possível registrar o atendente da mensagem");
    }
  }
  // O responsável identifica um envio feito diretamente por alguém da equipe.
  if (userId) await resumeConversationAfterManualSend(organizationId, conversationId, userId);

  try {
    if (await pausarIaPorRespuestaManual(organizationId, conversationId)) {
      publish(organizationId, {
        type: "conversation.updated",
        data: { conversation: { id: conversationId } },
      });
    }
  } catch (err) {
    console.error(
      `[caixa de entrada] não foi possível pausar a IA em ${conversationId} após o envio`,
      err instanceof Error ? err.message : err
    );
  }
}
