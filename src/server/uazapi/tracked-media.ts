import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { messageScope, PRIMARY_UAZ } from "@/lib/uaz-account";
import { publish } from "@/server/events/bus";
import { rawUazId, scopedUazId, uazRequest, type UazapiAccess } from "./client";
import { applyUazReceipt } from "./receipts";
import { providerStatus } from "./webhook";

export const TRACK_SOURCE = "wordpane_crm";

// A resposta HTTP e o eco do webhook podem chegar em qualquer ordem.
// Só a mesma conta pode vincular o ID, e ele nunca é substituído.
export async function bindMedia(org: string, key: string, localId: string, providerId: string, status?: string | null) {
  if (!/^msg_[a-z0-9]{20}$/.test(localId)) return;
  const { message, mediaAsset } = schema;
  const [bound] = await getDb().update(message).set({ waMessageId: providerId })
    .from(mediaAsset).where(and(
      eq(message.id, localId), eq(message.organizationId, org), eq(message.direction, "out"),
      eq(message.mediaAssetId, mediaAsset.id), eq(mediaAsset.organizationId, org),
      sql`${mediaAsset.payload}->>'uazAccount' = ${key}`,
      sql`(${message.waMessageId} is null or ${message.waMessageId} = ${providerId})`,
    )).returning({ id: message.id });
  if (bound) await applyUazReceipt(org, providerId, status ?? undefined);
}

const lookup = z.object({
  messages: z.array(z.object({
    fromMe: z.literal(true), wasSentByApi: z.literal(true),
    track_source: z.literal(TRACK_SOURCE), track_id: z.string(),
    messageid: z.string().trim().min(1).max(256), status: z.string(),
  })).length(1),
});

export async function recoverMedia(org: string, access: UazapiAccess, localId: string) {
  const key = access.accountKey ?? PRIMARY_UAZ;
  const result = lookup.safeParse(await uazRequest(access, "/message/find", {
    track_source: TRACK_SOURCE, track_id: localId, limit: 2,
  }, undefined, 8000));
  const match = result.success && result.data.messages[0];
  if (!match || match.track_id !== localId) return;
  const status = providerStatus(match.status);
  if (status) await bindMedia(org, key, localId, scopedUazId(messageScope(org, key), match.messageid), status);
}

// Um erro de transporte nunca sobrescreve um recibo que chegou antes dele.
export async function markMediaIssue(org: string, localId: string, uncertain: boolean, reason: string) {
  const { message } = schema;
  const status = uncertain ? "pending" : "failed";
  const error = uncertain ? "A Uazapi não confirmou o envio. Confira o WhatsApp antes de reenviar." : reason;
  const [changed] = await getDb().update(message).set({ status, error }).where(and(
    eq(message.id, localId), eq(message.organizationId, org), isNull(message.waMessageId),
  )).returning({ conversationId: message.conversationId });
  if (changed) {
    publish(org, { type: "message.status", data: { ...changed, messageId: localId, status, error } });
    return status;
  }
  const [row] = await getDb().select({ status: message.status }).from(message)
    .where(and(eq(message.id, localId), eq(message.organizationId, org)));
  return row?.status;
}

// messages_update traz só o ID remoto. Consultar apenas quando existe
// anexo em aberto nesta conta e o recibo não encontrou uma mensagem.
export async function reconcileReceipts(org: string, access: UazapiAccess, ids: string[]) {
  if (!ids.length) return;
  const key = access.accountKey ?? PRIMARY_UAZ;
  const { message, mediaAsset } = schema;
  const unresolved = await getDb().select({ id: message.id }).from(message)
    .innerJoin(mediaAsset, eq(message.mediaAssetId, mediaAsset.id))
    .where(and(
      eq(message.organizationId, org), eq(mediaAsset.organizationId, org),
      eq(message.direction, "out"), eq(message.status, "pending"), isNull(message.waMessageId),
      sql`${mediaAsset.payload}->>'uazAccount' = ${key}`,
      sql`${message.createdAt} >= now() - interval '1 day'`,
    )).limit(4);
  if (!unresolved.length) return;
  // Em lotes grandes, consultar pelos rastreios locais limita o número de requisições.
  if (ids.length > unresolved.length) {
    await Promise.allSettled(unresolved.map(row => recoverMedia(org, access, row.id)));
    return;
  }
  await Promise.allSettled(ids.map(async scopedId => {
    const id = rawUazId(scopedId);
    if (!id) return;
    const parsed = lookup.safeParse(await uazRequest(access, "/message/find", { id, limit: 2 }, undefined, 5000));
    const match = parsed.success && parsed.data.messages[0];
    if (match && match.messageid === id)
      await bindMedia(org, key, match.track_id, scopedId, providerStatus(match.status));
  }));
}
