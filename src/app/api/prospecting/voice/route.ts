import { measured } from "@/server/ai/meter";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { decryptSecret } from "@/lib/crypto";
import { checkRateLimit } from "@/lib/rate-limit";
import { storedVoice, synthesizeVoice, VoiceProviderError } from "@/server/ai/voice-provider";
import { mismoOrigen } from "@/server/oauth/puerta";
import { prospectingEnabled } from "@/server/prospecting/access";

export const POST = withAuth(async (session, req: Request) => {
  const org = session.organizationId;
  if (!mismoOrigen(req) || !canUseModule(session, "prospecting", true) || !await prospectingEnabled(org))
    return apiError(403, "forbidden", "Seu perfil não permite preparar áudios de prospecção.");
  const input = await parseBody(req, z.object({ text: z.string().trim().min(1).max(950) }));
  if (!input.ok) return input.response;
  if (!checkRateLimit(`prospecting:voice:${org}`, { windowMs: 60_000, max: 6 }).allowed)
    return apiError(429, "rate_limit", "Aguarde um minuto antes de gerar outro áudio.");
  const voice = await storedVoice(org);
  if (!voice) return apiError(409, "voice_missing", "Configure a voz em Configurações → IA.");
  try {
    const spoken = input.data.text.replace(/(?:https?:\/\/|www\.)\S+|[*_~`]/gi, " ").replace(/\s+/g, " ").trim();
    if (!spoken) return apiError(422, "missing_text", "Escreva o texto da abordagem.");
    const audio = await measured({org,provider:voice.settings.provider||"elevenlabs",model:voice.settings.model,kind:"voice",estimate:(voice.settings.rate??0)*spoken.length/1000},async()=>voice.settings.provider&&voice.settings.provider!=="elevenlabs"?(await import("@/server/ai/speech")).speak(org,voice.settings,spoken):synthesizeVoice(decryptSecret(voice.key!), voice.settings, spoken));
    return new Response(new Uint8Array(audio.data), {
      headers: { "Content-Type": "audio/ogg", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    return apiError(502, "voice_provider", error instanceof VoiceProviderError ? error.message : "Não foi possível gerar o áudio.");
  }
});
