import { z } from "zod";
import { decryptSecret, encryptSecret, type EncryptedValue } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { voiceSettingsInput, type VoiceSettings } from "@/lib/audio/voice-settings";
import { isOggOpusMono } from "@/lib/audio/ogg-opus";
import { MIME_NOTA_DE_VOZ } from "@/server/whatsapp/nota-de-voz";

const baseUrl = process.env.WORDPANE_LOCAL_SIMULATOR === "1" && process.env.ELEVENLABS_LOCAL_MOCK === "1"
  ? "http://simulador:8097" : "https://api.elevenlabs.io";
const modelResult = z.array(z.object({
  model_id: z.string(), name: z.string().optional(), can_do_text_to_speech: z.boolean().optional(),
}));
const voicePage = z.object({
  voices: z.array(z.object({ voice_id: z.string(), name: z.string().nullable().optional() })),
  next_page_token: z.string().nullable().optional(),
});
export type VoiceChoice = { id: string; name: string };
export class VoiceProviderError extends Error {}

export async function storedVoice(org: string) {
  const [row] = await getSql()<{ settings: VoiceSettings; key: EncryptedValue|null }[]>`
    select settings, api_key as key from ai_voice_settings where organization_id=${org}`;
  return row ?? null;
}

export async function saveVoice(org: string, input: z.infer<typeof voiceSettingsInput>) {
  const { apiKey, ...settings } = input;
  if (settings.provider && settings.provider!=="elevenlabs"){
    await getSql()`insert into ai_voice_settings(organization_id, api_key, settings) values(${org}, null, ${JSON.stringify(settings)}::text::jsonb) on conflict(organization_id) do update set settings=excluded.settings`
    return true
  }
  if (apiKey) {
    await getSql()`insert into ai_voice_settings(organization_id, api_key, settings)
      values(${org}, ${JSON.stringify(encryptSecret(apiKey))}::text::jsonb, ${JSON.stringify(settings)}::text::jsonb)
      on conflict(organization_id) do update set api_key=excluded.api_key, settings=excluded.settings`;
    return true;
  }
  const rows = await getSql()`update ai_voice_settings set settings=${JSON.stringify(settings)}::text::jsonb
    where organization_id=${org} returning organization_id`;
  return rows.length > 0;
}

export async function voiceKey(org: string, provided?: string) {
  if (provided) return provided;
  const row = await storedVoice(org);
  if (!row?.key) throw new VoiceProviderError("Informe a chave da API da ElevenLabs.");
  const token=decryptSecret(row.key)

  return token;
}

async function request(key: string, path: string, body?: object) {
  let result: Response;
  try {
    result = await fetch(baseUrl + path, {
      method: body ? "POST" : "GET",
      headers: { "xi-api-key": key, ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(body ? 7000 : 8000),
      redirect: "error",
      cache: "no-store",
    });
  } catch {
    throw new VoiceProviderError("Não foi possível conectar à ElevenLabs. Tente novamente.");
  }
  if (!result.ok) {
    void result.body?.cancel().catch(() => {});
    if (result.status === 401 || result.status === 403)
      throw new VoiceProviderError("Confira a chave e as permissões da API da ElevenLabs.");
    if (result.status === 429)
      throw new VoiceProviderError("A ElevenLabs atingiu o limite de uso. Confira os créditos da conta.");
    throw new VoiceProviderError("A ElevenLabs não aceitou a solicitação. Confira o modelo e a voz.");
  }
  return result;
}

export async function availableVoiceModels(key: string): Promise<VoiceChoice[]> {
  const res = await request(key, "/v1/models");
  return modelResult.parse(await res.json()).filter(model => model.can_do_text_to_speech)
    .map(model => ({ id: model.model_id, name: model.name ?? model.model_id }));
}

export async function availableVoices(key: string, query: string, cursor?: string) {
  const params = new URLSearchParams({ page_size: "30" });
  if (query) params.set("search", query);
  if (cursor) params.set("next_page_token", cursor);
  const res = await request(key, "/v2/voices?" + params);
  const page = voicePage.parse(await res.json());
  return {
    voices: page.voices.map(voice => ({ id: voice.voice_id, name: voice.name ?? voice.voice_id })),
    cursor: page.next_page_token ?? null,
  };
}

export async function synthesizeVoice(key: string, selection: Pick<VoiceSettings, "model" | "voiceId"> & {speed?:number}, text: string) {
  const res = await request(key, "/v1/text-to-speech/" + encodeURIComponent(selection.voiceId) + "?output_format=opus_48000_32", {
    model_id: selection.model,
    voice_settings:selection.speed ? {speed:selection.speed}:undefined,
    text,
  });
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = res.body?.getReader();
  if (!reader) throw new VoiceProviderError("A ElevenLabs retornou um áudio vazio.");
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2 * 1024 * 1024) {
      await reader.cancel();
      throw new VoiceProviderError("O áudio gerado ultrapassou o tamanho esperado.");
    }
    chunks.push(value);
  }
  const data = Buffer.concat(chunks, size);
  if (!isOggOpusMono(data))
    throw new VoiceProviderError("A ElevenLabs não retornou um áudio Ogg/Opus mono compatível com o WhatsApp.");
  return { data, mimeType: MIME_NOTA_DE_VOZ, fileName: "resposta-da-ia.ogg" };
}
