import {speechCredential,speak} from "@/server/ai/speech"
import { measured } from "@/server/ai/meter";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { checkRateLimit } from "@/lib/rate-limit";
import { voiceDefaults, voiceSelection, voiceSettingsInput } from "@/lib/audio/voice-settings";
import { mismoOrigen } from "@/server/oauth/puerta";
import {
  availableVoiceModels, availableVoices, saveVoice, storedVoice, synthesizeVoice, voiceKey, VoiceProviderError,
} from "@/server/ai/voice-provider";

const noStore = { "Cache-Control": "private, no-store" };
const denied = () => apiError(403, "forbidden", "Somente administradores podem configurar a voz da IA.");
const options = z.discriminatedUnion("op", [
  z.object({ op: z.literal("models"), apiKey: voiceSelection.shape.apiKey }),
  z.object({ op: z.literal("voices"), apiKey: voiceSelection.shape.apiKey, query: z.string().trim().max(100), cursor: z.string().max(1000).optional() }),
  voiceSelection.extend({ op: z.literal("preview"), speed:z.number().min(.7).max(1.2).optional(), text: z.string().trim().min(1).max(350) }),
]);

export const GET = withAuth(async s => {
  if (!canConfigure(s.role)) return denied();
  const row = await storedVoice(s.organizationId);
  return Response.json({
    settings: row?.settings ?? voiceDefaults, connected: !!row, elevenConnected:!!row?.key,
  }, { headers: noStore });
});

export const PUT = withAuth(async (s, req: Request) => {
  if (!canConfigure(s.role) || !mismoOrigen(req)) return denied();
  const body = await parseBody(req, voiceSettingsInput);
  if (!body.ok) return body.response;
  const v=body.data
  if(v.mode==="label"&&!v.labelId)return apiError(422,"label","Escolha uma etiqueta.")
  if(v.provider&&v.provider!=="elevenlabs"){
   if(!await speechCredential(s.organizationId,v).catch(()=>null))return apiError(422,"connection","Selecione uma conexão da Central de IA.")
  }else if(!v.apiKey&&!await voiceKey(s.organizationId).catch(()=>null))return apiError(422,"missing_key","Informe a chave da ElevenLabs.")
  if (!await saveVoice(s.organizationId, body.data)) return apiError(422, "missing_key", "Informe a chave da API da ElevenLabs.");
  return Response.json({ ok: true });
});

export const POST = withAuth(async (s, req: Request) => {
  if (!canConfigure(s.role) || !mismoOrigen(req)) return denied();
  const body = await parseBody(req, options);
  if (!body.ok) return body.response;
  const input = body.data;
  if (!checkRateLimit(`ai-voice:${s.organizationId}:${input.op}`, { max: input.op === "preview" ? 6 : 20, windowMs: 60_000 }).allowed)
    return apiError(429, "rate_limit", "Aguarde um minuto antes de tentar novamente.");
  try {
    if(input.op==="preview"&&input.provider&&input.provider!=="elevenlabs"){
      const audio=await measured({org:s.organizationId,provider:input.provider,model:input.model,kind:"voice_test",estimate:(input.rate??0)*input.text.length/1000},()=>speak(s.organizationId,input,input.text))
      return new Response(new Uint8Array(audio.data),{headers:{...noStore,"Content-Type":"audio/ogg"}})
    }
    const key = await voiceKey(s.organizationId, input.apiKey);
    if (input.op === "models") return Response.json({ models: await availableVoiceModels(key) }, { headers: noStore });
    if (input.op === "voices") return Response.json(await availableVoices(key, input.query, input.cursor), { headers: noStore });
    const audio = await measured({org:s.organizationId,provider:"elevenlabs",model:input.model,kind:"voice_test",estimate:(input.rate??0)*input.text.length/1000},()=>synthesizeVoice(key, input, input.text));
    return new Response(new Uint8Array(audio.data), { headers: { ...noStore, "Content-Type": "audio/ogg", "X-Content-Type-Options": "nosniff" } });
  } catch (err) {
    return apiError(502, "voice_provider", err instanceof VoiceProviderError ? err.message : "Não foi possível consultar a ElevenLabs.");
  }
});
