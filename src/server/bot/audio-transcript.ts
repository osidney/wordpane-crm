import {assigned} from "@/server/ai/center";
import { setTimeout as sleep } from "node:timers/promises";
import { apiError } from "@/lib/api";
import { apiRoot, OPENAI_BASE_URL } from "@/lib/ai/presets";
import { resolveAiProvider } from "@/lib/ai/provider";
import { audioDefaultModels, type AudioProvider } from "@/lib/audio/notes";
import { getSql } from "@/lib/db";
import { audioCredential } from "@/server/ai/audio-credentials";
import { transcribeAudioAsset } from "@/server/ai/audio-notes";

export async function agentAudioTranscript(org: string, mediaId: string) {
  const sql = getSql();
  const [audio] = await sql<{
    id: string; conversation_id:string; active: boolean; transcript: string | null; state: string | null;
    provider: AudioProvider | null; model: string | null;
  }[]>`
    select m.id,m.conversation_id, (c.ai_enabled and c.handoff_at is null and not c.archived) as active,
      n.transcript, n.state,
      coalesce(n.speech_provider, s.speech_provider) as provider,
      coalesce(n.speech_model, s.speech_model) as model
    from message m
    join conversation c on c.id=m.conversation_id and c.organization_id=m.organization_id
    join media_asset a on a.id=m.media_asset_id and a.organization_id=m.organization_id
    left join audio_note n on n.message_id=m.id and n.organization_id=m.organization_id
    left join audio_note_settings s on s.organization_id=m.organization_id and (s.transcript or s.summary)
    where m.organization_id=${org} and m.media_asset_id=${mediaId}
      and m.direction='in' and m.type<>'revoked' and a.kind='audio' and not c.is_test
    order by m.created_at desc limit 1`;
  if (!audio) return apiError(404, "not_found", "Áudio recebido não encontrado.");
  if (!audio.active) return apiError(409, "ai_paused", "A IA está pausada nesta conversa.");

  function result(transcript: string) {
    return Response.json({ transcript }, { headers: { "Cache-Control": "no-store" } });
  }
  if (audio.transcript) return result(audio.transcript);
  // A nota e o agente processam em paralelo. Deixe a fila terminar antes de
  // pedir a transcrição ao provedor de novo.
  if (audio.state === "pending") {
    for (let attempt = 0; attempt < 22; attempt++) {
      await sleep(1000);
      const [note] = await sql`select transcript,state from audio_note where organization_id=${org} and message_id=${audio.id}`;
      if (typeof note?.transcript === "string" && note.transcript) return result(note.transcript);
      if (note?.state !== "pending") {
        audio.state = note?.state ?? null;
        break;
      }
    }
  }
  if (audio.state === "pending" || audio.state === "failed")
    return apiError(503, "transcript_unavailable", "A transcrição do áudio está indisponível no momento.");

  let { provider, model } = audio;
  const route=await assigned(org,"audio");
  if(route&&(route.vendor==="openai"||route.vendor==="openrouter")){provider=route.vendor;model=route.model}
  if (!provider || !model) {
    const agent = await resolveAiProvider(org);
    if (!agent.ok || apiRoot(agent.provider.baseUrl) !== OPENAI_BASE_URL)
      return apiError(409, "audio_provider_unconfigured", "O CRM não tem um provedor dedicado para transcrever este áudio.");
    provider = "openai";
    model = audioDefaultModels.openai.speechModel;
  }
  if (!route && !(await audioCredential(org, provider)))
    return apiError(422, "audio_key_unavailable", "A chave do provedor de transcrição está indisponível.");
  try {
    return result(await transcribeAudioAsset(org, mediaId, provider, model, 25_000,audio.conversation_id));
  } catch {
    return apiError(502, "audio_transcription_failed", "Não foi possível transcrever o áudio.");
  }
}
