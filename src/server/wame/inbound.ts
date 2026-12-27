import { z } from "zod";
import { wameMessageId, WAME_CHANNELS, type WameChannel } from "@/lib/wame";
import { safeEqual, type WebhookMessage, type WebhookStatus } from "@/server/inbox/webhook";
import { resolveWameWebhook } from "./settings";

type Connection = NonNullable<Awaited<ReturnType<typeof resolveWameWebhook>>>;
type Inbound = {
  peer: string;
  profileName: string | null;
  message: WebhookMessage;
};
export type WameEvent = {
  organizationId: string;
  id: string;
  channel: WameChannel;
  messages: Inbound[];
  statuses: WebhookStatus[];
};

const maxBody = 2 * 1024 * 1024;
const envelope = z.object({
  object: z.literal("wame"),
  official: z.boolean(),
  instance: z.string().min(1).max(256),
  provider: z.enum(WAME_CHANNELS),
  entry: z.array(z.object({
    id: z.string().optional(),
    changes: z.array(z.object({ field: z.string(), value: z.unknown() })),
  })),
});
const valueSchema = z.object({
  messaging_product: z.string().optional(),
  metadata: z.object({
    phone_number_id: z.string().optional(),
    display_phone_number: z.string().optional(),
  }).optional(),
  contacts: z.array(z.unknown()).nullish(),
  messages: z.array(z.unknown()).nullish(),
  statuses: z.array(z.unknown()).nullish(),
});

// O ID da instância é a própria chave. Nunca guardar o envelope, o ID da entrada,
// os campos de erro livres, URLs de perfil/mídia ou IDs que carreguem segredos.
function inputSchemas(key: string, token: string) {
  const secrets = [key, token].flatMap(value => [
    value, Buffer.from(value).toString("base64url"), Buffer.from(value).toString("base64"),
  ]);
  const clean = z.string().max(32768).transform(value => {
    let text = value.replaceAll("\0", "");
    for (const secret of secrets) text = text.replaceAll(secret, "[oculto]");
    return text;
  });
  const id = z.union([z.string(), z.number().int().positive().transform(String)])
    .pipe(z.string().min(1).max(1024).regex(/^[a-zA-Z0-9_.+~:/=-]+$/))
    .refine(v => !v.includes("://") && !secrets.some(s => v.includes(s)));
  const peer = id.refine(v => /^[a-zA-Z0-9_+.~-]{1,256}$/.test(v) && !v.startsWith("-"));
  const timestamp = z.union([z.string().regex(/^\d{1,13}$/), z.number().int()])
    .transform(value => Number(value) >= 1e12 ? Math.floor(Number(value) / 1000) : Number(value))
    .refine(seconds => seconds > 0 && seconds <= Date.now() / 1000 + 300)
    .transform(String);
  const media = z.object({ caption: clean.optional() }).optional();
  const option = z.object({ id: clean.optional(), title: clean.optional() }).optional();
  return {
    contact: z.object({
      wa_id: peer.nullish(), user_id: peer.nullish(),
      profile: z.object({ name: clean.nullish(), username: clean.nullish() }).nullish(),
    }),
    message: z.object({
      id, timestamp,
      type: z.string().max(48).regex(/^[a-z_]+$/).refine(v => !secrets.some(s => v.includes(s))),
      from: peer.nullish(), from_user_id: peer.nullish(),
      chat_type: z.enum(["individual", "private"]).optional(),
      from_me: z.literal(false).optional(), fromMe: z.literal(false).optional(),
      is_echo: z.literal(false).optional(), direction: z.enum(["in", "incoming", "inbound"]).optional(),
      text: z.object({ body: clean }).optional(),
      button: z.object({ text: clean.optional(), payload: clean.optional() }).optional(),
      interactive: z.object({ button_reply: option, list_reply: option }).optional(),
      context: z.object({ id: id.optional() }).nullish(),
      image: media, document: media, video: media, audio: media, sticker: media,
      location: z.object({
        latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
        name: clean.optional(), address: clean.optional(),
      }).optional(),
      referral: z.object({
        source_id: clean.optional(), source_type: clean.optional(), headline: clean.optional(),
        body: clean.optional(), ctwa_clid: clean.optional(),
      }).optional(),
    }),
    status: z.object({
      id, timestamp,
      status: z.enum(["sent", "delivered", "read", "played", "failed"]),
      recipient_type: z.enum(["individual", "private"]).optional(), recipient_id: peer.optional(),
      errors: z.array(z.object({ code: z.number().int() })).catch([]),
    }),
  };
}

export function normalizeWameEvent(
  payload: unknown,
  connection: Connection,
  token: string,
): WameEvent | null {
  const parsed = envelope.safeParse(payload);
  if (!parsed.success) return null;
  const { official, instance, provider: channel, entry } = parsed.data;
  const { key, id, organizationId, enabledChannels } = connection;
  if (!official || !key || !safeEqual(instance, key) || !enabledChannels.includes(channel)) return null;
  const schemas = inputSchemas(key, token);
  const messages = new Map<string, Inbound>();
  const statuses: WebhookStatus[] = [];
  for (const item of entry) {
    for (const change of item.changes) {
      if (change.field !== "messages") continue;
      const result = valueSchema.safeParse(change.value);
      if (!result.success) return null;
      const value = result.data;
      const numberId = value.metadata?.phone_number_id;
      if (numberId !== undefined && !safeEqual(numberId, key)) return null;
      // O envelope compatível com Cloud API pode manter "whatsapp" no corpo.
      // A rota é determinada exclusivamente pelo provider validado acima.
      const product = value.messaging_product;
      if (product !== undefined && product !== "whatsapp" && product !== channel) return null;
      const names = new Map<string, string>();
      for (const row of value.contacts ?? []) {
        const contact = schemas.contact.safeParse(row);
        if (!contact.success) continue;
        const { profile, user_id, wa_id } = contact.data;
        const name = profile?.name?.trim() || profile?.username?.trim();
        if (!name) continue;
        if (user_id) names.set(user_id, name.slice(0, 256));
        if (wa_id) names.set(wa_id, name.slice(0, 256));
      }
      for (const row of value.messages ?? []) {
        const parsedMessage = schemas.message.safeParse(row);
        if (!parsedMessage.success) continue;
        const { from, from_user_id, context, ...body } = parsedMessage.data;
        const peer = from || from_user_id;
        if (!peer || peer === value.metadata?.display_phone_number ||
            peer === item.id || ["reaction", "edit", "system", "request_welcome", "revoke", "ephemeral"].includes(body.type)) continue;
        const localId = wameMessageId(id, channel, peer, body.id);
        if (messages.has(localId)) continue;
        if (body.type === "text" && !body.text?.body.trim()) continue;
        messages.set(localId, {
          peer,
          profileName: names.get(peer) ?? (from_user_id ? names.get(from_user_id) : null) ?? null,
          message: {
            ...body,
            from: from ?? undefined, from_user_id: from_user_id ?? undefined,
            context: context ?? undefined,
          },
        });
      }
      for (const row of value.statuses ?? []) {
        const status = schemas.status.safeParse(row);
        if (!status.success) continue;
        const { id, timestamp, status: state, errors, recipient_id } = status.data;
        // No Telegram a numeração é por chat. Sem destinatário não existe recibo inequívoco.
        if (channel === "telegram" && !recipient_id) continue;
        statuses.push({ id, timestamp, recipient_id, status: state === "played" ? "read" : state, errors: errors.slice(0, 1) });
      }
    }
  }
  return { organizationId, id, channel, messages: [...messages.values()], statuses };
}

export async function prepareWameWebhook(req: Request, token: string): Promise<Response | WameEvent> {
  if (!/^[0-9a-f]{64}$/.test(token)) return new Response(null, { status: 404 });
  let connection: Connection | null;
  try {
    connection = await resolveWameWebhook(token);
  } catch {
    return Response.json({ received: false }, { status: 503 });
  }
  if (!connection) return new Response(null, { status: 404 });

  let payload: unknown;
  try {
    const reader = req.body?.getReader();
    if (!reader) return new Response(null, { status: 400 });
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > maxBody) {
        await reader.cancel();
        return new Response(null, { status: 413 });
      }
      chunks.push(value);
    }
    payload = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return new Response(null, { status: 400 });
  }
  const event = normalizeWameEvent(payload, connection, token);
  if (!event) return new Response(null, { status: 403 });
  if (!event.messages.length && !event.statuses.length) return Response.json({ received: true });
  return event;
}
