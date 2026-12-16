import { participantAddress, participantName } from "@/lib/whatsapp-group-mentions";
import { parseFeedbackOption } from "@/lib/support-feedback";
import { messageScope, PRIMARY_UAZ, uazIdentity } from "@/lib/uaz-account";
import { anuncioDeWhatsapp } from "@/server/attribution/referral";
import { z } from "zod";
import { scopedUazId } from "./client";
import type { MediaInput } from "@/server/inbox/ingest";
import { normalizeMx } from "@/lib/meta/client";

const text = z.string().nullish();
const msg = z.object({
  messageid: z.string().min(1).max(256),
  id: text,
  chatid: z.string().min(1),
  sender_pn: text,
  sender_lid: text,
  sender: text,
  senderName: text,
  fromMe: z.boolean(),
  isGroup: z.boolean().optional(),
  wasSentByApi: z.boolean().optional(),
  track_id: text,
  track_source: text,
  messageType: text,
  text,
  referral:z.unknown().optional(),
  content: z.unknown().optional(),
  buttonOrListid: text,
  quoted: text,
  messageTimestamp: z.number().positive(),
  status: text,
});
export const hookEnvelope = z.object({
  token: z.string().min(1).max(512),
  EventType: z.string().max(100),
  message: z.unknown().optional(),
  event: z.unknown().optional(),
  state: text,
  type: text,
  instance: z.unknown().optional(),
  chat: z.object({ wa_name: text, name: text }).nullish().catch(null),
});
export type UazHook = z.infer<typeof hookEnvelope>;
const mediaKinds = {
  image: "image",
  video: "video",
  audio: "audio",
  ptt: "audio",
  document: "document",
  sticker: "sticker",
} as const;
const kindSchema = z.enum([
  "image",
  "video",
  "audio",
  "ptt",
  "document",
  "sticker",
]);
export function inboundUaz(org: string, raw: unknown, key = PRIMARY_UAZ, groupsEnabled = false, groupName?: string | null) {
  const validated = msg.safeParse(raw);
  if (!validated.success) return null;
  const m = validated.data;
  const group = /^\d+(?:-\d+)?@g\.us$/.test(m.chatid);
  if (group ? !groupsEnabled : m.isGroup || !/@(?:s\.whatsapp\.net|c\.us|lid)$/.test(m.chatid)) return null;
  const digits = (jid: string | undefined | null) =>
    jid?.match(/^(\d{6,16})(?::\d+)?@(?:s\.whatsapp\.net|c\.us)$/)?.[1];
  const number = group ? null : digits(m.chatid) ?? (!m.fromMe ? digits(m.sender_pn) : null);
  const lid = m.chatid.match(/^(\d{5,20})@lid$/)?.[0];
  if (!group && !number && !lid) return null;
  const phone = number ? normalizeMx(number) : null;
  const identity = {
    identity: uazIdentity(key, group ? m.chatid : phone ?? "uazlid:" + lid),
    phone,
    waUserId: null,
    profileName: group ? groupName?.trim().slice(0, 250) || null : m.fromMe ? null : (m.senderName ?? null),
  };
  const content = (
    typeof m.content === "object" && m.content !== null ? m.content : {}
  ) as Record<string, unknown>;
  const getText = (x: unknown) =>
    typeof x === "string" && x.trim() ? x.trim() : null;
  const ad=z.object({contextInfo:z.object({externalAdReply:z.object({ctwaClid:text,sourceId:text,sourceUrl:text,title:text}).optional()}).optional()}).safeParse(content);
  const reply=ad.success?ad.data.contextInfo?.externalAdReply:null;
  const anuncio=anuncioDeWhatsapp(m.referral) ?? anuncioDeWhatsapp(reply && {ctwa_clid:reply.ctwaClid,source_id:reply.sourceId,source_url:reply.sourceUrl,headline:reply.title});
  const label =
    getText(m.text) ??
    getText(m.buttonOrListid) ??
    getText(content.selectedDisplayText) ??
    getText(content.caption) ??
    getText(content.text) ??
    getText(m.content);
  // Uazapi may return the selected ID separately from the visible button title.
  const offerReply = [m.buttonOrListid, content.selectedButtonId, content.selectedId, m.text]
    .find((value): value is string => typeof value === "string" && /^wp-offer-[a-f0-9]{12}$/.test(value));
  const singleSelect = z.object({ selectedRowID: text, selectedRowId: text }).safeParse(content.singleSelectReply);
  const feedback = [m.buttonOrListid, content.selectedRowID, content.selectedRowId, content.selectedId,
    singleSelect.data?.selectedRowID, singleSelect.data?.selectedRowId]
    .find((value): value is string => typeof value === "string" && parseFeedbackOption(value) !== null);
  const selected = group ? undefined : offerReply ?? feedback;
  const normalized =
    m.messageType?.toLowerCase().replace(/message$/, "") ?? "text";
  if (
    [
      "protocol",
      "reaction",
      "senderkeydistribution",
      "messagesecret",
      "edited",
      "groupstatus",
    ].includes(normalized)
  )
    return null;
  const mediaKey = kindSchema.safeParse(normalized);
  const kind = mediaKey.success ? mediaKinds[mediaKey.data] : null;
  const media: MediaInput | null = kind
    ? {
        kind,
        waMediaId: null,
        mimeType: getText(content.mimetype),
        fileName: getText(content.fileName),
        caption: getText(content.caption) ?? label,
        payload: { uazAccount: key, uazapiMediaId: m.id ?? m.messageid },
        fetchStatus: "pending",
      }
    : null;
  const type = kind ?? (label ? "text" : "unsupported");
  return {
    ...(anuncio && !group ? {anuncio} : {}),
    group,
    groupSenderName: group && !m.fromMe ? participantName(m.senderName) ?? "Participante" : undefined,
    groupSenderIds: group && !m.fromMe
      ? [...new Set([m.sender_pn, m.sender_lid, m.sender].map(participantAddress).filter((id): id is string => Boolean(id)))]
      : undefined,
    status: providerStatus(m.status),
    timeMs: Math.trunc(m.messageTimestamp),
    deviceText: m.fromMe && m.wasSentByApi === false && ["conversation","extendedtext","text"].includes(normalized) && !!m.text?.trim() && m.text.trim() === label && !selected,
    trackId: m.track_id, trackSource: m.track_source,
    apiEcho: m.fromMe && m.wasSentByApi === true,
    fromMe: m.fromMe,
    organizationId: org,
    identity,
    waMessageId: scopedUazId(messageScope(org, key), m.messageid),
    type,
    text: offerReply && !group ? "Confirmar" : label,
    ...(selected ? { interactiveReplyId: selected } : {}),
    timestamp: String(Math.floor(m.messageTimestamp / 1000)),
    replyToWaMessageId: m.quoted ? scopedUazId(messageScope(org, key), m.quoted) : null,
    media,
  };
}
const receiptSchema = z.object({
  MessageIDs: z.array(z.string().min(1).max(256)).max(2000).nullish(),
  Type: text,
  Timestamp: z.number().optional(),
  IsGroup: z.boolean().optional(),
});
export function uazReceipts(org: string, hook: UazHook, key = PRIMARY_UAZ) {
  const receipt = receiptSchema.safeParse(hook.event);
  if (!receipt.success || receipt.data.IsGroup || hook.type === "GroupReceipts")
    return [];
  const status = providerStatus(hook.state ?? receipt.data.Type);
  if (!status) return [];
  return (receipt.data.MessageIDs ?? []).map((id) => ({
    id: scopedUazId(messageScope(org, key), id),
    status,
    timestamp: String(receipt.data.Timestamp ?? 0),
  }));
}

export function providerStatus(raw: string | null | undefined) {
  const statuses: Record<string, string> = {
    sent: "sent",
    delivered: "delivered",
    read: "read",
    played: "read",
    failed: "failed",
  };
  return statuses[(raw ?? "").toLowerCase()] ?? null;
}
