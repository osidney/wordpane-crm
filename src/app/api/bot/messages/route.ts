import { isManaged } from "@/server/ai/team-store";
import { setTimeout as delay } from "node:timers/promises";
import { responseCadenceDelay } from "@/lib/agent-response-cadence";
import { and, eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { apiError, parseBody } from "@/lib/api";
import { requireBotKey, resolveInstanceOrg } from "@/server/bot/auth";
import {
  cuerpoRespuesta,
  MENSAJE_SUPERADO,
  pideCallarSiSuperado,
} from "@/server/bot/respuesta";
import { despachoDe, despachoSuperado } from "@/server/dispatch/outbox";
import { replyWithConfiguredVoice } from "@/server/ai/voice-reply";
import { SendError, VoiceReplyPaused } from "@/server/inbox/send";
import { guardarRespuestaDePrueba } from "@/server/lab/sandbox";

export const dynamic = "force-dynamic";
const paused = () => apiError(409, "ai_paused", "A IA está pausada nesta conversa.");
const superseded = () => apiError(409, "dispatch_superado", MENSAJE_SUPERADO);

/**
 * Envío del cerebro externo A TRAVÉS del CRM: el token de WhatsApp nunca sale
 * de aquí. Usa el mismo camino que el composer de la bandeja (`sendText`), así
 * que el mensaje queda en el hilo marcado como IA, respeta la ventana de 24 h
 * y hereda el guard de sandbox del Laboratorio.
 *
 * 033 — En una conversación de prueba del Laboratorio (`is_test`) la
 * respuesta se GUARDA en el hilo y no se envía: es como un cerebro externo
 * contesta una corrida. Antes respondía 409 `sandbox_violation`.
 *
 * 409 tipados: ai_paused (un humano tomó la conversación) · window_closed ·
 * sandbox_violation · message_limit (022: el canal no admite más mensajes
 * hasta que el cliente escriba; hoy, el tope de TikTok) · dispatch_superado
 * (075: solo si el cerebro mandó `dispatchId` y `dropIfSuperseded`).
 */
export async function POST(req: Request) {
  const denied = requireBotKey(req);
  if (denied) return denied;

  const organizationId = await resolveInstanceOrg();
  if (!organizationId) {
    return apiError(409, "no_org", "Esta instância ainda não tem uma organização.");
  }

  const body = await parseBody(req, cuerpoRespuesta);
  if (!body.ok) return body.response;

  // Gate de handoff: el bot JAMÁS habla sobre una conversación pausada. Se
  // relee aquí porque entre que el bot pidió el contexto y armó su respuesta
  // (segundos de un LLM) el dueño pudo haber tomado la conversación.
  const db = getDb();
  const readConversation = () => db
    .select({
      aiEnabled: sql<boolean>`${schema.conversation.aiEnabled} and not crm_labels_human(${schema.conversation.organizationId},${schema.conversation.id})`,
      handoffAt: schema.conversation.handoffAt,
      isTest: schema.conversation.isTest,
      lastInboundAt: schema.conversation.lastInboundAt,
    })
    .from(schema.conversation)
    .where(
      and(
        eq(schema.conversation.organizationId, organizationId),
        eq(schema.conversation.id, body.data.conversationId)
      )
    )
    .limit(1);
  const [conv] = await readConversation();
  if (!conv) return apiError(404, "not_found", "Conversa não encontrada.");

  /**
   * 075 — Con `dispatchId`, el cerebro dice qué turno contesta. Sin él, todo
   * sigue como antes: un cerebro que no lo conoce no nota nada.
   */
  let currentDispatch: Awaited<ReturnType<typeof despachoDe>> = null;
  if (body.data.dispatchId) {
    const despacho = await despachoDe(organizationId, body.data.dispatchId);
    currentDispatch = despacho;
    if (!despacho) {
      return apiError(404, "dispatch_desconocido", "Envio não encontrado.");
    }
    if (despacho.conversationId !== body.data.conversationId) {
      return apiError(
        422,
        "conversacion_no_corresponde",
        "O envio pertence a outra conversa."
      );
    }
    /**
     * El cliente volvió a escribir mientras el cerebro pensaba: hay un
     * despacho posterior con toda la ráfaga. Si salieran las dos respuestas,
     * el cliente leería dos mensajes seguidos que se pisan. Solo si el
     * cerebro lo pidió: uno que no sepa callarse leería este 409 como fallo.
     */
    if (pideCallarSiSuperado(body.data) && (await despachoSuperado(despacho))) {
      console.info(
        `[bot] ${despacho.id} substituída em ${despacho.conversationId}: o cliente enviou outra mensagem. Responda à solicitação mais recente.`
      );
      return superseded();
    }
  }

  if (!conv.isTest && await isManaged(organizationId,body.data.dispatchId??"")) return paused();
  if (!conv.aiEnabled || conv.handoffAt) {
    return paused();
  }
  if (conv.isTest) {
    const guardada = await guardarRespuestaDePrueba({
      organizationId,
      conversationId: body.data.conversationId,
      text: body.data.text,
    });
    return Response.json({ messageId: guardada.messageId, status: "sent" });
  }

  try {
    const result = await replyWithConfiguredVoice({
      ...body.data,
      organizationId,
      messageIds: currentDispatch?.messageIds ?? undefined,
      waitBeforeText: async () => {
        const [profile] = await db.select({ mode: schema.agentProfile.responseCadence })
          .from(schema.agentProfile)
          .where(eq(schema.agentProfile.organizationId, organizationId))
          .limit(1);
        const elapsed = conv.lastInboundAt ? Date.now() - conv.lastInboundAt.getTime() : 0;
        const pause = responseCadenceDelay(profile?.mode ?? "natural", body.data.text, elapsed);
        if (pause > 0) await delay(pause, undefined, { signal: req.signal });
      },
      beforeSend: async () => {
        req.signal.throwIfAborted();
        const [latest] = await readConversation();
        if (await isManaged(organizationId,body.data.dispatchId??"")) throw paused();
        if (!latest?.aiEnabled || latest.handoffAt || latest.isTest) throw paused();
        if (currentDispatch && await despachoSuperado(currentDispatch)) throw superseded();
        req.signal.throwIfAborted();
      },
    });
    return Response.json(result);
  } catch (err) {
    if (req.signal.aborted) return apiError(408, "request_aborted", "O envio foi cancelado.");
    if (err instanceof Response) return err;
    if (err instanceof VoiceReplyPaused) return paused();
    if (err instanceof SendError) {
      if (err.code === "window_closed") {
        return apiError(409, "window_closed", err.message);
      }
      if (err.code === "sandbox_violation") {
        return apiError(409, "sandbox_violation", err.message);
      }
      if (err.code === "message_limit") {
        return apiError(409, "message_limit", err.message);
      }
      // Un texto de más de 4,096 caracteres por WhatsApp ya daba 422
      // `invalid_body` (lo cortaba el esquema): se conserva el código.
      if (err.code === "text_too_long") {
        return apiError(422, "invalid_body", err.message);
      }
      return apiError(502, err.code, err.message);
    }
    throw err;
  }
}
