import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getSql } from "@/lib/db";
import { resolveAiProvider } from "@/lib/ai/provider";
import { presetDeBaseUrl } from "@/lib/ai/presets";
import {
  audioSettings,
  defaultAudioSettings,
  type AudioSettings,
} from "@/lib/audio/notes";
export const GET = withAuth(async (s) => {
  if (!canConfigure(s.role))
    return apiError(403, "forbidden", "Acesso restrito à administração.");
  const [row] = await getSql()<
    AudioSettings[]
  >`select transcript,summary,speech_model as "speechModel",summary_model as "summaryModel" from audio_note_settings where organization_id=${s.organizationId}`;
  return Response.json(row || defaultAudioSettings, {
    headers: { "Cache-Control": "no-store" },
  });
});
export const PUT = withAuth(async (s, req: Request) => {
  if (
    !canConfigure(s.role) ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return apiError(403, "forbidden", "Acesso negado.");
  const body = await parseBody(req, audioSettings);
  if (!body.ok) return body.response;
  const a = body.data,
    org = s.organizationId;
  if (a.transcript || a.summary) {
    const p = await resolveAiProvider(org);
    if (!p.ok || presetDeBaseUrl(p.provider.baseUrl) !== "openrouter")
      return apiError(
        422,
        "provider",
        "Salve uma conexão ativa com a OpenRouter antes de ativar os áudios.",
      );
  }
  await getSql().begin(async (tx) => {
    await tx`insert into audio_note_settings values (${org},${a.transcript},${a.summary},${a.speechModel},${a.summaryModel}) on conflict (organization_id) do update set transcript=excluded.transcript, summary=excluded.summary,speech_model=excluded.speech_model,summary_model=excluded.summary_model`;
    await tx`delete from audio_note where organization_id=${org} and state='pending' and not ((show_transcript and ${a.transcript}) or (show_summary and ${a.summary}))`;
    await tx`update audio_note set show_transcript=show_transcript and ${a.transcript}, show_summary=show_summary and ${a.summary} where organization_id=${org} and state='pending'`;
  });
  return Response.json(a);
});
