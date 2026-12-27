import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { normalizeMx } from "@/lib/meta/client";
import { parseFeedbackOption } from "@/lib/support-feedback";
import { wameIdentity, wameMessageId, WAME_CHANNELS } from "@/lib/wame";
import { anuncioDeWhatsapp } from "@/server/attribution/referral";
import { BSUID_PREFIX, FB_PREFIX, IG_PREFIX } from "@/server/inbox/identity";
import { contenidoEntrante, ingestInboundMessage, mediaInputFrom } from "@/server/inbox/ingest";
import { applyStatusUpdate } from "@/server/inbox/status";
import type { WebhookMessage } from "@/server/inbox/webhook";
import type { WameEvent } from "./inbound";
import { getWameAccess, markWameInbound } from "./settings";

// Durante a troca de provedor, a mesma entrega pode ter chegado primeiro pela
// integração nativa. Coincidir apenas o ID não basta: conferir empresa, canal e pessoa.
async function nativeDuplicates(event: WameEvent) {
  const { channel, messages, organizationId } = event;
  const duplicates = new Set<string>();
  if (channel === "telegram" || messages.length === 0) return duplicates;
  const prefix = channel === "instagram" ? "ig_" : channel === "messenger" ? "fb_" : "";
  const byId = new Map(messages.map(m => [prefix + m.message.id, m]));
  const { message, conversation, contact } = schema;
  const existing = await getDb()
    .select({ id: message.waMessageId, identity: contact.waIdentity, userId: contact.waUserId })
    .from(message)
    .innerJoin(conversation, and(eq(conversation.id, message.conversationId),
      eq(conversation.organizationId, message.organizationId)))
    .innerJoin(contact, and(eq(contact.id, conversation.contactId),
      eq(contact.organizationId, message.organizationId)))
    .where(scoped(message.organizationId, organizationId,
      eq(message.direction, "in"), eq(conversation.channel, channel), eq(contact.channel, channel),
      eq(conversation.isTest, false), inArray(message.waMessageId, [...byId.keys()])));
  for (const row of existing) {
    const current = row.id && byId.get(row.id);
    if (!current || row.identity.startsWith("wame:")) continue;
    const { peer, message } = current;
    const identity = channel === "instagram" ? IG_PREFIX + peer : channel === "messenger" ? FB_PREFIX + peer
      : message.from ? normalizeMx(peer) : BSUID_PREFIX + peer;
    if (row.identity === identity || (channel === "whatsapp" && message.from_user_id &&
      (row.userId === message.from_user_id || row.identity === BSUID_PREFIX + message.from_user_id))) {
      duplicates.add(message.id);
    }
  }
  return duplicates;
}

function content(message: WebhookMessage) {
  switch (message.type) {
    case "text":
    case "button":
    case "interactive":
      return contenidoEntrante(message);
    case "image":
    case "document":
    case "video":
    case "audio":
    case "sticker":
      // A mídia da WAME não é um ativo da Graph API. Guardar somente a legenda.
      return { type: message.type, text: message[message.type]?.caption?.trim() || null };
    case "location":
      if (message.location) return { type: "location", text: null };
  }
  return { type: "unsupported", text: null };
}

export async function ingestWameEvent(organizationId: string, payload: unknown): Promise<void> {
  const event = payload as WameEvent;
  if (!event || event.organizationId !== organizationId || !WAME_CHANNELS.includes(event.channel)) return;
  const { id, channel, messages, statuses } = event;
  // O evento já foi autenticado e filtrado antes da fila. Conferir novamente
  // o vínculo da conta em cada tentativa, inclusive após remoção ou bloqueio.
  if (!(await getWameAccess(organizationId, id, channel))) return;
  for (const status of statuses) {
    const messageId = wameMessageId(id, channel, status.recipient_id ?? "", status.id);
    await applyStatusUpdate(organizationId, { ...status, id: messageId }, "wame");
  }

  const duplicates = await nativeDuplicates(event);
  for (const { peer, profileName, message } of messages) {
    const body = content(message);
    if (!body || duplicates.has(message.id)) continue;
    const phone = channel === "whatsapp" && message.from && /^\+?\d{6,16}$/.test(peer)
      ? normalizeMx(peer.replace(/^\+/, "")) : null;
    const option = message.interactive?.list_reply?.id;
    const media = body.type === "location" ? mediaInputFrom(message) : null;
    await ingestInboundMessage({
      organizationId,
      identity: { identity: wameIdentity(id, channel, peer), channel, phone, profileName, waUserId: null },
      waMessageId: wameMessageId(id, channel, peer, message.id),
      timestamp: message.timestamp,
      type: body.type,
      text: body.text,
      media,
      replyToWaMessageId: message.context?.id ? wameMessageId(id, channel, peer, message.context.id) : null,
      interactiveReplyId: parseFeedbackOption(option) ? option : undefined,
      anuncio: channel === "whatsapp" ? anuncioDeWhatsapp(message.referral) : null,
      onRecorded: () => markWameInbound(id, organizationId, channel, message.timestamp),
      despertar: Boolean(body.text || media),
    });
  }
}
