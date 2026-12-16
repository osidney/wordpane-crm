import { bindMedia, reconcileReceipts, TRACK_SOURCE } from "@/server/uazapi/tracked-media";
import { acceptSync } from "@/server/uazapi/sync";
import { PRIMARY_UAZ } from "@/lib/uaz-account";
import { safeEqual } from "@/server/inbox/webhook";
import { ingestInboundMessage, ingestManualEcho } from "@/server/inbox/ingest";
import { applyUazReceipt } from "@/server/uazapi/receipts";
import {
  uazCredentials,
  uazEnabled,
  updateUazConnection,
} from "@/server/uazapi/settings";
import { hookEnvelope, inboundUaz, uazReceipts } from "@/server/uazapi/webhook";

export const dynamic = "force-dynamic";
export async function POST(
  req: Request,
  ctx: { params: Promise<{ organizationId: string }> },
) {
  if (!uazEnabled()) return new Response(null, { status: 404 });
  const { organizationId } = await ctx.params;
  if (!/^[\w-]{1,128}$/.test(organizationId))
    return new Response(null, { status: 404 });
  const limit = 2 * 1024 * 1024;
  const reader = req.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  let size = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return new Response(null, { status: 413 });
    }
    chunks.push(value);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return new Response(null, { status: 400 });
  }
  const event = hookEnvelope.safeParse(raw);
  if (!event.success) return new Response(null, { status: 400 });
  const key = new URL(req.url).searchParams.get("account") ?? PRIMARY_UAZ;
  const access = await uazCredentials(organizationId, key);
  if (!access || !safeEqual(access.token, event.data.token))
    return new Response(null, { status: 401 });
  const hook = event.data;
  if (hook.EventType === "messages_update") {
    const unmatched: string[] = [];
    for (const receipt of uazReceipts(organizationId, hook, key)) {
      if (await applyUazReceipt(organizationId, receipt.id, receipt.status) === "unmatched")
        unmatched.push(receipt.id);
    }
    await reconcileReceipts(organizationId, access, unmatched);
  } else if (hook.EventType === "messages") {
    const m = inboundUaz(organizationId, hook.message, key, access.groupsEnabled, hook.chat?.wa_name || hook.chat?.name);
    if (m?.apiEcho) {
      // Sending creates the message. Echoes may confirm it before the send returns.
      if (m.trackSource === TRACK_SOURCE && m.trackId)
        await bindMedia(organizationId, key, m.trackId, m.waMessageId, m.status);
      else if (m.status)
        await applyUazReceipt(organizationId, m.waMessageId, m.status);
    } else if (!m || !(await acceptSync(organizationId,key,m,access.sync,access.syncSince,hook.chat?.wa_name || hook.chat?.name))) {
      return new Response(null, { status: 204 });
    } else if (m.fromMe) {
      await ingestManualEcho(
        organizationId,
        {
          id: m.waMessageId,
          to: m.identity.identity,
          timestamp: m.timestamp,
          type: m.type,
          text: { body: m.text ?? "" },
          context: m.replyToWaMessageId
            ? { id: m.replyToWaMessageId }
            : undefined,
        },
        m.media,
        m.identity,
      );
    } else if (m)
      await ingestInboundMessage({ ...m, despertar: (access.sync.mode !== "selective" || access.sync.ai) && !m.group && m.type !== "unsupported" });
  } else if (hook.EventType === "connection") {
    const state =
      hook.state ?? (hook.instance as { status?: string } | null)?.status;
    if (
      state === "connected" ||
      state === "disconnected" ||
      state === "hibernated"
    )
      await updateUazConnection(organizationId, state === "connected", key);
  }
  return new Response(null, { status: 204 });
}
