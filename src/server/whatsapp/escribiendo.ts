import { uazKey, uazAddress, uazRecipient, PRIMARY_UAZ } from "@/lib/uaz-account";
import { rawUazId, uazRequest, type UazapiAccess } from "@/server/uazapi/client";
import { uazCredentials } from "@/server/uazapi/settings";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { graphRequest } from "@/lib/meta/client";
import { getCredentialsByOrg } from "@/server/whatsapp/credentials";

const RECORDING_DURATION_MS = 9000;
const PRESENCE_TIMEOUT_MS = 1500;
const PRESENCE_MAX_BYTES = 32 * 1024;

type Typing = { cancelled: boolean; composing?: Promise<unknown> };
type Activity = { typing?: Typing; stopRecording?: () => Promise<void> };
const activities = new Map<string, Activity>();

function activityFor(organizationId: string, conversationId: string) {
  const key = JSON.stringify([organizationId, conversationId]);
  const activity = activities.get(key) ?? {};
  activities.set(key, activity);
  return {
    activity,
    release() {
      if (!activity.typing && !activity.stopRecording && activities.get(key) === activity) activities.delete(key);
    },
  };
}

export type ResultadoEscribiendo =
  | { ok: true }
  | { ok: false; reason: "sandbox" | "canal_sin_soporte" | "no_connection" | "no_inbound" | "meta_error" };

/**
 * «Escribiendo…» + marcar leído el último entrante.
 *
 * Best-effort: nunca lanza. Lo usan el cerebro (`POST /api/bot/typing`,
 * cuando empieza a pensar) y, desde la 078, el CRM al encolar el turno: así el
 * cliente ve «escribiendo…» mientras se espera a que termine su ráfaga, y esos
 * segundos no parecen un bot que no contesta. WhatsApp lo muestra hasta 25 s o
 * hasta que llega la respuesta.
 *
 * Quien llama decide si la IA puede hablar; aquí solo se cuidan el sandbox y
 * el canal.
 */
export async function mostrarEscribiendo(
  organizationId: string,
  conv: Pick<typeof schema.conversation.$inferSelect, "id" | "isTest" | "channel">
): Promise<ResultadoEscribiendo> {
  if (conv.isTest) return { ok: false, reason: "sandbox" };
  if (conv.channel !== "whatsapp") return { ok: false, reason: "canal_sin_soporte" };

  const { activity, release } = activityFor(organizationId, conv.id);
  const typing: Typing = { cancelled: !!activity.stopRecording };
  activity.typing ??= typing;
  try {
    const msgs = await getDb()
      .select({ waMessageId: schema.message.waMessageId })
      .from(schema.message)
      .where(
        and(
          eq(schema.message.organizationId, organizationId),
          eq(schema.message.conversationId, conv.id),
          eq(schema.message.direction, "in"),
          isNotNull(schema.message.waMessageId)
        )
      )
      .orderBy(desc(schema.message.createdAt))
      .limit(1);
    const wamid = msgs[0]?.waMessageId;
    if (!wamid) return { ok: false, reason: "no_inbound" };
    if (wamid.startsWith("wame:")) return { ok: false, reason: "canal_sin_soporte" };

    const { uaz, key, number } = await identificaConexao(organizationId, conv.id);
    if (!uaz && key !== PRIMARY_UAZ) return {ok:false,reason:"no_connection"};
    if (uaz) {
      const id = rawUazId(wamid);
      if (!id) return { ok: false, reason: "no_inbound" };
      if (!number) return { ok: false, reason: "no_connection" };
      if (typing.cancelled || activity.typing !== typing) return { ok: true };
      await uazRequest(uaz, "/message/markread", { id: [id] });
      if (typing.cancelled) return { ok: true };
      typing.composing = uazRequest(uaz, "/message/presence", { number, presence: "composing", delay: 25000 },
        PRESENCE_MAX_BYTES, PRESENCE_TIMEOUT_MS);
      await typing.composing;
      return { ok: true };
    }
    const creds = await getCredentialsByOrg(organizationId);
    if (!creds) return { ok: false, reason: "no_connection" };

    await graphRequest(`${creds.phoneNumberId}/messages`, {
      method: "POST",
      token: creds.token,
      body: {
        messaging_product: "whatsapp",
        status: "read",
        message_id: wamid,
        typing_indicator: { type: "text" },
      },
    });
    return { ok: true };
  } catch {
    return { ok: false, reason: "meta_error" };
  } finally {
    if (activity.typing === typing) delete activity.typing;
    release();
  }
}

async function identificaConexao(organizationId: string, conversationId: string) {
  const [contact] = await getDb()
    .select({ phone: schema.contact.phone, identity: schema.contact.waIdentity })
    .from(schema.conversation)
    .innerJoin(schema.contact, and(
      eq(schema.conversation.contactId, schema.contact.id),
      eq(schema.conversation.organizationId, schema.contact.organizationId),
    ))
    .where(and(
      eq(schema.conversation.organizationId, organizationId),
      eq(schema.conversation.id, conversationId),
      eq(schema.conversation.channel, "whatsapp"),
      eq(schema.conversation.isTest, false),
    ))
    .limit(1);
  // A presença da conexão principal não pode chegar ao cliente de outra instância.
  if (contact?.identity.startsWith("wame:")) {
    return { number: null, recipient: null, key: "wame", uaz: null };
  }
  const key = uazKey(contact?.identity ?? "");
  const number = contact?.phone ?? (contact ? uazAddress(contact.identity) : null);
  const recipient = contact ? uazRecipient(contact.phone, contact.identity) : null;
  return { number, recipient, key, uaz: await uazCredentials(organizationId, key) };
}

/** Inicia em paralelo à síntese e devolve a limpeza idempotente do turno. */
export function iniciarGravacaoUazapi(organizationId: string, conversationId: string) {
  const { activity, release } = activityFor(organizationId, conversationId);
  const previousRecording = activity.stopRecording?.();
  const typing = activity.typing;
  if (typing) typing.cancelled = true;

  let stopped = false;
  let stopping: Promise<void> | undefined;
  const connection = (async () => {
    const { uaz, recipient: number } = await identificaConexao(organizationId, conversationId);
    if (!uaz?.connected || !number) return;
    // Uma digitação em trânsito deve terminar antes de trocar para gravação.
    await Promise.allSettled([previousRecording, typing?.composing]);
    if (!stopped) {
      await uazRequest(uaz, "/message/presence", { number, presence: "recording", delay: RECORDING_DURATION_MS },
        PRESENCE_MAX_BYTES, PRESENCE_TIMEOUT_MS).catch(() => undefined);
    }
    return { uaz, number };
  })().catch(() => undefined);

  function stop() {
    stopped = true;
    stopping ??= connection.then(async (target) => {
      if (target && activity.stopRecording === stop) await suspenderPresenca(target.uaz, target.number);
    }).finally(() => {
      if (activity.stopRecording === stop) delete activity.stopRecording;
      release();
    });
    return stopping;
  }

  activity.stopRecording = stop;
  return stop;
}

async function suspenderPresenca(uaz: UazapiAccess, number: string) {
  await uazRequest(uaz, "/message/presence", { number, presence: "paused" },
    PRESENCE_MAX_BYTES, PRESENCE_TIMEOUT_MS).catch(() => undefined);
}

export async function cancelarDigitacaoUazapi(
  organizationId: string,
  conv: Pick<typeof schema.conversation.$inferSelect, "id" | "isTest" | "channel">,
) {
  if (conv.isTest || conv.channel !== "whatsapp") return;
  const { activity, release } = activityFor(organizationId, conv.id);
  try {
    if (activity.stopRecording) return await activity.stopRecording();
    if (activity.typing) {
      activity.typing.cancelled = true;
      await activity.typing.composing?.catch(() => undefined);
    }
    const { uaz, number } = await identificaConexao(organizationId, conv.id);
    if (uaz && number && !activity.stopRecording) await suspenderPresenca(uaz, number);
  } catch {
    // O indicador também vence com o limite configurado na solicitação.
  } finally {
    release();
  }
}
