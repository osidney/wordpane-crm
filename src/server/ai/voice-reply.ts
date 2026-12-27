import { measured } from "@/server/ai/meter";
import { createHash } from "node:crypto";
import { after } from "next/server";
import { decryptSecret } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { planSpokenReply } from "@/lib/audio/reply-speech";
import { getBranding } from "@/server/branding";
import { iniciarGravacaoUazapi } from "@/server/whatsapp/escribiendo";
import { SendError, sendMediaMessage, sendText } from "@/server/inbox/send";
import { storedVoice, synthesizeVoice } from "./voice-provider";
import type { CuerpoRespuesta } from "@/server/bot/respuesta";

type Reply = CuerpoRespuesta & {
  specialistName?: string;
  voiceMode?: "incoming" | "off";
  voiceOutput?: "audio" | "both";
  usageContext?: import("./meter").UsageContext; voiceId?:string;speed?:number; organizationId: string; messageIds?: string[]; waitBeforeText?: () => Promise<void>; beforeSend: () => Promise<void> };
type Sent = { messageId: string; voiceMessageId?: string };

const globalForVoice = globalThis as typeof globalThis & { voiceRepliesInFlight?: Map<string, Promise<Sent>> };
const inFlight = globalForVoice.voiceRepliesInFlight ??= new Map<string, Promise<Sent>>();

export async function replyWithConfiguredVoice(input: Reply): Promise<Sent> {
  const { organizationId, conversationId, text } = input;
  const sendWritten = async (voiceReplyKey?: string) => {
    await input.waitBeforeText?.();
    await input.beforeSend();
    return sendText({ organizationId, conversationId, text, aiGenerated: true, agentTrace: input.trace, voiceReplyKey });
  };
  if (input.voiceMode === "off") return sendWritten();
  const stored = await storedVoice(organizationId);
  if (!stored || stored.settings.mode === "off")
    return sendWritten();

  const pg = getSql();
  const [context] = await pg<{ name: string; incoming: string | null; preferred:boolean;spoke: boolean; agent: string | null }[]>`
    select p.name,
      exists(select 1 from crm_contact_label cl join crm_label lb on lb.organization_id=cl.organization_id and lb.id=cl.label_id where cl.organization_id=p.organization_id and cl.contact_id=p.id and not lb.archived and cl.label_id::text=${stored.settings.labelId??""}) preferred,
      (select m.type from message m where m.organization_id=c.organization_id and m.conversation_id=c.id and m.direction='in'
        ${input.messageIds?.length ? pg`and m.id = any(${pg.array(input.messageIds)}::text[])` : pg``}
        order by m.created_at desc, m.id desc limit 1) incoming,
      exists(select 1 from message m where m.organization_id=c.organization_id and m.conversation_id=c.id
        and m.direction='out' and m.type='audio' and m.ai_generated and m.status <> 'failed') spoke,
      (select a.name from agent_profile a where a.organization_id=c.organization_id) agent
    from conversation c join contact p on p.id=c.contact_id and p.organization_id=c.organization_id
    where c.organization_id=${organizationId} and c.id=${conversationId} and c.channel='whatsapp' and not c.is_test
      and p.wa_identity not like 'wame:%'`;
  if (!context || (stored.settings.mode==="label"&&!context.preferred))
    return sendWritten();

  // Para cérebros antigos a última mensagem recebida identifica a rodada.
  const [last] = input.dispatchId ? [] : await pg<{id: string}[]>`select id from message
    where organization_id=${organizationId} and conversation_id=${conversationId} and direction='in'
    order by created_at desc,id desc limit 1`;
  const turn = input.dispatchId ?? last?.id;
  const key = turn ? createHash("sha256").update(JSON.stringify([organizationId, conversationId, turn, text])).digest("hex") : undefined;
  if (key) {
    const active = inFlight.get(key);
    if (active) return active;
  }

  const deliver = async (): Promise<Sent> => {
    const writtenKey = key && key + ":text";
    const voiceKey = key && key + ":voice";
    let audioId: string | undefined;
    let recordedVoice = false;
    if (voiceKey && writtenKey) {
      const previous = await pg<{ id: string; status: string; key: string; follow: boolean | null }[]>`
        select m.id, m.status, m.ai_voice_reply_key as key,
          (a.payload->>'sendWritten')::boolean follow
        from message m left join media_asset a on a.id=m.media_asset_id and a.organization_id=m.organization_id
        where m.organization_id=${organizationId} and m.ai_voice_reply_key in (${voiceKey}, ${writtenKey})`;
      const written = previous.find(row => row.key === writtenKey);
      const spoken = previous.find(row => row.key === voiceKey);
      if (written) return { messageId: written.id, voiceMessageId: spoken?.status !== "failed" ? spoken?.id : undefined };
      if (spoken) {
        if (spoken.status === "failed")
          throw new SendError("meta_unavailable", "O envio de voz anterior ficou sem confirmação. Confira o histórico.");
        if (!spoken.follow) return { messageId: spoken.id, voiceMessageId: spoken.id };
        audioId = spoken.id;
        recordedVoice = true;
      }
    }
    if (!recordedVoice) {
      const agent = input.specialistName || context.agent || "assistente virtual de " + (await getBranding(organizationId)).name;
      const plan = planSpokenReply({
        settings: {
          ...stored.settings,
          ...(stored.settings.mode==="label"?{mode:"always" as const}:{}),
          ...(input.voiceMode === "incoming" ? { mode: "incoming", introduceOnText: false } as const : {}),
          output: input.voiceOutput ?? stored.settings.output,
        },
        incomingAudio: context.incoming === "audio", spokeBefore: context.spoke,
        agent, name: context.name, text, speechText: input.speechText,
      });
      if (plan) {
        await input.beforeSend();
        const stopRecording = iniciarGravacaoUazapi(organizationId, conversationId);
        try {
          const file = await measured({org:organizationId,provider:stored.settings.provider||"elevenlabs",model:stored.settings.model,...input.usageContext,kind:"voice",estimate:(stored.settings.rate??0)*plan.speech.length/1000},async () => {
           const selection={...stored.settings,voiceId:input.voiceId||stored.settings.voiceId,speed:input.speed??stored.settings.speed}
           if(selection.provider&&selection.provider!=="elevenlabs")return (await import("./speech")).speak(organizationId,selection,plan.speech)
           return synthesizeVoice(decryptSecret(stored.key!),selection,plan.speech)
          }).catch(() => null);
          if (file) {
            await input.beforeSend();
            try {
              const audio = await sendMediaMessage({
                organizationId, conversationId, file, voz: true,
                ai: { spokenText: plan.speech, trace: input.trace, voiceReplyKey: voiceKey, sendWritten: plan.sendWritten },
              });
              audioId = audio.messageId;
              if (!plan.sendWritten) return { messageId: audioId, voiceMessageId: audioId };
            } catch (err) {
              // Rejeições de formato são definitivas. Falhas de rede podem ter entregue o áudio.
              if (!(err instanceof SendError) || ![400, 415, 422].includes(err.providerRejectionStatus ?? 0)) throw err;
            }
          }
        } finally {
          const cleanup = stopRecording();
          after(() => cleanup);
        }
      }
    }
    const sent = await sendWritten(writtenKey);
    return audioId ? { ...sent, voiceMessageId: audioId } : sent;
  };

  const promise = deliver();
  if (key) inFlight.set(key, promise);
  try {
    return await promise;
  } finally {
    if (key) inFlight.delete(key);
  }
}
