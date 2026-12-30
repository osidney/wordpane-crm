import { participantAddress } from "@/lib/whatsapp-group-mentions";
import { conSesion } from "@/server/http/compartido";
import {
  MAX_TEXT_CHARS_ANY_CHANNEL,
  TEXT_TOO_LONG_ANY_CHANNEL,
} from "@/server/channels/capabilities";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getConversation, listMessages } from "@/server/inbox/queries";
import { serializeMessage } from "@/server/inbox/ingest";
import { resolverCitas } from "@/server/inbox/quotes";
import { reaccionesDe } from "@/server/inbox/reacciones";
import { SendError, sendStructured, sendText } from "@/server/inbox/send";
import { claimRecoverySend, recoveryDraft, recordRecoverySend, releaseRecoverySend } from "@/server/my-day/recovery";
import { todayInTz } from "@/lib/time/slots";
import { businessTimezone } from "@/server/analytics/period";
import { pausarIaTrasEnvioDeLaBandeja } from "@/server/inbox/pausa-manual";


type Params = { params: Promise<{ id: string }> };

export const GET = conSesion(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const row = await getConversation(session.organizationId, id);
  if (!row) return apiError(404, "not_found", "Conversa não encontrada");

  const url = new URL(req.url);
  const sinceParam = url.searchParams.get("since");
  const since = sinceParam ? new Date(sinceParam) : undefined;
  const messages = await listMessages(
    session.organizationId,
    id,
    since && !Number.isNaN(since.getTime()) ? since : undefined
  );
  // 039: las citas del hilo se resuelven en un solo query.
  const citas = await resolverCitas(
    session.organizationId,
    messages.map((r) => r.message)
  );
  // 072: y sus reacciones, también en uno.
  const reacciones = await reaccionesDe(
    session.organizationId,
    messages.map((r) => r.message.id)
  );
  return Response.json({
    messages: messages.map((r) => ({
      ...(!("capabilities" in session) && r.message.direction==="out" && r.message.feedbackOperatorId ? {operatorId:r.message.feedbackOperatorId}:{}),
      ...serializeMessage(
        r.message,
        r.media,
        r.message.replyToWaMessageId
          ? citas.get(r.message.replyToWaMessageId) ?? null
          : null,
        reacciones.get(r.message.id) ?? []
      )
    })),
  });
});

// 039: id LOCAL del mensaje al que se responde citando (opcional).
const replyToMessageId = z.string().trim().min(1).max(64).optional();

// 008: además de texto, el body acepta ubicación y contactos (discriminado
// por `type`; sin `type` sigue siendo texto — compat con clientes previos).
const sendSchema = z.union([
  z.object({
    type: z.literal("text").optional(),
    // 022: el tope de aquí es el del canal que más admite; el de cada
    // canal lo comprueba el envío (`text_too_long`).
    text: z.string().trim().min(1).max(MAX_TEXT_CHARS_ANY_CHANNEL, TEXT_TOO_LONG_ANY_CHANNEL),
    replyToMessageId,
    recoveryId: z.uuid().optional(),
    shopShareId: z.uuid().optional(),
    groupMentions: z.array(z.object({
      id: z.string().max(40).refine(id => id === participantAddress(id), "Participante inválido."),
      label: z.string().min(1).max(150).refine(value => !/[@\r\n]/u.test(value), "Nome inválido."),
    })).max(20).optional(),
  }),
  z.object({
    type: z.literal("location"),
    location: z.object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      name: z.string().trim().max(1000).optional(),
      address: z.string().trim().max(1000).optional(),
    }),
    replyToMessageId,
  }),
  z.object({
    type: z.literal("contacts"),
    contacts: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(200),
          phone: z.string().trim().min(5).max(30),
        })
      )
      .min(1)
      .max(5),
    replyToMessageId,
  }),
]);

const SEND_ERROR_STATUS: Record<SendError["code"], number> = {
  sandbox_violation: 403,
  not_connected: 409,
  reconnect_required: 409,
  window_closed: 409,
  message_limit: 409,
  text_too_long: 422,
  meta_error: 422,
  meta_unavailable: 503,
  upload_failed: 502,
  reply_unavailable: 422,
  invalid_group_mentions: 422,
};

export const POST = conSesion(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const body = await parseBody(req, sendSchema);
  if (!body.ok) return body.response;

  const data = body.data;
  const shareId = "text" in data ? data.shopShareId : undefined;
  const recovery = "text" in data && !("capabilities" in session) ? data.recoveryId : undefined;
  try {
    if (!shareId && "text" in data && data.text.includes("/loja/p/")) {
      const {getEnv}=await import("@/lib/env");
      if(data.text.includes(new URL(getEnv().APP_BASE_URL).origin+"/loja/p/"))
        return apiError(409,"shop_changed","Insira o produto pelo catálogo para gerar um link desta conversa.");
    }
    if(shareId && "text" in data) {
      const {claimShopShare,storePerson}=await import("@/server/shop-orders/shares");
      if(recovery || "capabilities" in session || !await storePerson(session,id,true)
         || !await claimShopShare(session.organizationId,session.userId,id,shareId,data.text))
        return apiError(409,"shop_changed","O link já foi utilizado ou a oferta mudou. Insira o produto novamente.");
    }
    if (recovery && (!await recoveryDraft(session,id,recovery,
      todayInTz(new Date(),await businessTimezone(session.organizationId))) ||
      !await claimRecoverySend(session,id,recovery)))
      return apiError(409,"recovery_changed","Este aviso mudou. Revise o texto antes de enviar como mensagem normal.");
    const result =
      "text" in data
        ? await sendText({
            conversationId: id,
            organizationId: session.organizationId,
            text: data.text,
            groupMentions: data.groupMentions,
            signatureUserId: "capabilities" in session ? undefined : session.userId,
            replyToMessageId: data.replyToMessageId,
          })
        : data.type === "location"
          ? await sendStructured({
              conversationId: id,
              organizationId: session.organizationId,
              kind: "location",
              location: data.location,
              replyToMessageId: data.replyToMessageId,
            })
          : await sendStructured({
              conversationId: id,
              organizationId: session.organizationId,
              kind: "contacts",
              contacts: data.contacts,
              replyToMessageId: data.replyToMessageId,
            });
    // 068: contestó una persona (desde la Bandeja o, por la API v1, con una
    // llave suya); la IA se hace a un lado, igual que si lo hubiera hecho
    // desde el teléfono. Solo tras un envío que salió.
    const responderId = "capabilities" in session ? undefined : session.userId;
    let recorded=false;
    if(shareId){
      const {completeShopShare}=await import("@/server/shop-orders/shares");
      recorded=await completeShopShare(session.organizationId,id,shareId,result.messageId).catch(()=>false);
    }
    await pausarIaTrasEnvioDeLaBandeja(session.organizationId, id, responderId, result.messageId);
    if (recovery) await recordRecoverySend(session,id,recovery,result.messageId)
      .catch(()=>{ console.warn("[retomadas] não foi possível registrar a mensagem enviada"); });
    return Response.json({ messageId: result.messageId,...(recorded?{shopShareId:shareId}:{}) });
  } catch (err) {
    if (err instanceof SendError) {
      const rejected = err.providerRejectionStatus !== undefined ||
        !["meta_error","meta_unavailable"].includes(err.code);
      if (recovery && rejected) await releaseRecoverySend(session,id,recovery).catch(()=>{});
      if (shareId && rejected) {
        const { releaseShopShare } = await import("@/server/shop-orders/shares");
        await releaseShopShare(session.organizationId,id,shareId).catch(()=>{});
      }
      return apiError(SEND_ERROR_STATUS[err.code], err.code, err.message);
    }
    throw err;
  }
});
