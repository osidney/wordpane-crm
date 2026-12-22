import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { scheduledAudioMaxBytes } from "@/lib/audio/scheduled";
import { canUseModule } from "@/lib/auth/crm-access";
import { getDb, schema } from "@/lib/db";
import { canReadConversation } from "@/server/access/scope";
import { scheduledChatDue } from "@/server/agenda/chat-time";
import { agendaDisabledResponse, agendaEnabled } from "@/server/agenda/flag";
import { getSettings } from "@/server/agenda/settings";
import { getConversation } from "@/server/inbox/queries";
import { prepareSend, SendError } from "@/server/inbox/send";
import { MediaValidationError, validateOutgoing } from "@/server/whatsapp/media";
import { prepararAudioSaliente } from "@/server/whatsapp/nota-de-voz";
import { mismoOrigen } from "@/server/oauth/puerta";

const meta = z.object({
  id: z.uuid(),
  date: z.iso.date(),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  voice: z.boolean(),
});
const audioMime = /^audio\/(?:aac|amr|mp4|mpeg|ogg|opus|webm)$/;
const oversized = () => apiError(413, "too_large", "O áudio pode ter até 16 MB.");
const invalid = () => apiError(415, "unsupported_type", "Escolha um áudio em MP3, M4A, AAC, AMR, OGG, Opus ou WebM.");
const jobs = schema.scheduledChat;

export const POST = withAuth(async (session, req: Request) => {
  if (!agendaEnabled()) return agendaDisabledResponse();
  if (req.headers.get("sec-fetch-site") === "cross-site" || !mismoOrigen(req)) return apiError(403, "origin", "Origem inválida.");
  if (!canUseModule(session, "inbox", true) || !canUseModule(session, "calendar", true))
    return apiError(403, "permission", "Seu perfil não permite agendar áudios.");

  const conversationId = new URL(req.url).searchParams.get("conversationId");
  if (!conversationId || conversationId.length > 2048 || !await canReadConversation(session, conversationId))
    return apiError(404, "missing", "Conversa indisponível.");

  const org = session.organizationId;
  const row = await getConversation(org, conversationId);
  if (!row || row.conversation.isTest) return apiError(404, "missing", "Conversa indisponível.");
  if (row.conversation.channel !== "whatsapp")
    return apiError(422, "channel", "O agendamento de áudio está disponível em conversas de WhatsApp.");

  const type = req.headers.get("content-type");
  if (!type?.startsWith("multipart/form-data;") || !req.body)
    return apiError(422, "invalid_body", "Anexe ou grave um áudio para agendar.");
  const maxRequest = scheduledAudioMaxBytes + 64 * 1024;
  if (Number(req.headers.get("content-length")) > maxRequest) return oversized();
  let size = 0;
  const limited = req.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, stream) {
      size += chunk.byteLength;
      if (size > maxRequest) stream.error(new Error("Áudio acima do limite."));
      else stream.enqueue(chunk);
    },
  }));
  const form = await new Response(limited, { headers: { "content-type": type } }).formData().catch(() => null);
  if (size > maxRequest) return oversized();
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size) return apiError(422, "empty_audio", "Anexe ou grave um áudio para agendar.");
  if (file.size > scheduledAudioMaxBytes) return oversized();
  const input = meta.safeParse({ id: form?.get("id"), date: form?.get("date"), time: form?.get("time"), voice: form?.get("voice") === "1" });
  if (!input.success) return apiError(422, "time", "Preencha a data e o horário do envio.");
  const { id, date, time, voice } = input.data;
  const { timezone } = await getSettings(org);
  const due = scheduledChatDue(date, time, timezone);
  if (!due) return apiError(422, "time", "Escolha uma data e um horário futuros válidos no fuso da agenda.");

  const base = file.type.toLowerCase().split(";")[0]?.trim();
  const mimeType = base === "audio/x-m4a" ? "audio/mp4" : base === "audio/mp3" ? "audio/mpeg" : base;
  if (!mimeType || !audioMime.test(mimeType)) return invalid();
  const fileName = file.name.split(/[\\/]/).at(-1)?.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 180) || "audio";
  try {
    const audio = prepararAudioSaliente({ data: Buffer.from(await file.arrayBuffer()), mimeType, fileName }, voice);
    if (validateOutgoing(audio.file.mimeType, audio.file.data.length) !== "audio") return invalid();
    const digest = createHash("sha256")
      .update(JSON.stringify([audio.file.mimeType, audio.file.fileName, audio.voice]))
      .update(audio.file.data)
      .digest("hex");
    const db = getDb();
    const match = and(eq(jobs.id, id), eq(jobs.organizationId, org));
    const matchesRequest = (job: Pick<typeof jobs.$inferSelect, "audioDigest" | "conversationId" | "creatorUserId" | "due">) =>
      job.audioDigest === digest && job.conversationId === conversationId && job.creatorUserId === session.userId &&
      job.due.getTime() === due.getTime();

    const [prior] = await db.select().from(jobs).where(match);
    if (prior) return matchesRequest(prior)
      ? Response.json({ id }, { status: 201 })
      : apiError(409, "conflict", "O identificador já foi usado em outro agendamento.");

    const target = await prepareSend(conversationId, org, false, "group-message");
    const scheduled = await db.transaction(async tx => {
      const [created] = await tx.insert(jobs).values({
        id, due, conversationId, organizationId: org, creatorUserId: session.userId,
        recipient: row.contact.name || row.contact.phone || "Contato", channel: "whatsapp",
        body: "Áudio do WhatsApp", audioDigest: digest,
        expectedPhone: target.recipient,
        expectedUazInstance: target.uazapi?.instanceId,
        expectedMetaPhoneNumberId: target.credentials?.phoneNumberId,
      }).onConflictDoNothing().returning({ id: jobs.id });
      if (!created) {
        const [existing] = await tx.select().from(jobs).where(match);
        return !!existing && matchesRequest(existing);
      }
      await tx.insert(schema.scheduledChatAudio).values({
        jobId: id, data: audio.file.data, mimeType: audio.file.mimeType,
        fileName: audio.file.fileName ?? fileName, voice: audio.voice,
      });
      return true;
    });
    return scheduled ? Response.json({ id }, { status: 201 })
      : apiError(409, "conflict", "O identificador já foi usado em outro agendamento.");
  } catch (error) {
    if (error instanceof MediaValidationError)
      return error.code === "too_large" ? oversized() : apiError(415, error.code, error.message);
    if (error instanceof SendError) return apiError(409, error.code, error.message);
    throw error;
  }
});
