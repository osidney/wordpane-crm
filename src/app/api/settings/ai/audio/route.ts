import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { last4 } from "@/lib/ai/presets";
import {
  audioProviders,
  audioProviderLabels,
  audioSettingsPut,
  defaultAudioSettings,
  type AudioSettings,
} from "@/lib/audio/notes";
import { audioCredentialStatuses } from "@/server/ai/audio-credentials";

export const GET = withAuth(async (s) => {
  if (!canConfigure(s.role))
    return apiError(403, "forbidden", "Acesso restrito à administração.");
  const [[settings], credentials] = await Promise.all([
    getSql()<AudioSettings[]>`
      select transcript, summary, speech_model as "speechModel", summary_model as "summaryModel",
        speech_provider as "speechProvider", summary_provider as "summaryProvider"
      from audio_note_settings where organization_id=${s.organizationId}`,
    audioCredentialStatuses(s.organizationId),
  ]);
  return Response.json({ ...(settings || defaultAudioSettings), credentials }, {
    headers: { "Cache-Control": "no-store" },
  });
});

export const PUT = withAuth(async (s, req: Request) => {
  if (!canConfigure(s.role) || req.headers.get("sec-fetch-site") === "cross-site")
    return apiError(403, "forbidden", "Acesso negado.");
  const body = await parseBody(req, audioSettingsPut);
  if (!body.ok) return body.response;
  const { tokens, ...settings } = body.data;
  const org = s.organizationId;
  const credentials = await audioCredentialStatuses(org);
  const required = new Set([
    ...(settings.transcript || settings.summary ? [settings.speechProvider] : []),
    ...(settings.summary ? [settings.summaryProvider] : []),
  ]);
  for (const provider of required) {
    if (!tokens?.[provider] && !credentials[provider])
      return apiError(422, "provider", `Salve uma chave da ${audioProviderLabels[provider]} para usar esse provedor nos áudios.`);
  }
  await getSql().begin(async (tx) => {
    for (const provider of audioProviders) {
      const token = tokens?.[provider];
      if (!token) continue;
      const secret = encryptSecret(token);
      await tx`insert into audio_note_credential (organization_id,provider,token_cipher,token_iv,token_tag,token_last4)
        values (${org},${provider},${secret.cipher},${secret.iv},${secret.tag},${last4(token)})
        on conflict (organization_id,provider) do update set token_cipher=excluded.token_cipher,
          token_iv=excluded.token_iv,token_tag=excluded.token_tag,token_last4=excluded.token_last4`;
    }
    const { transcript, summary, speechModel, summaryModel, speechProvider, summaryProvider } = settings;
    await tx`insert into audio_note_settings (organization_id,transcript,summary,speech_model,summary_model,speech_provider,summary_provider)
      values (${org},${transcript},${summary},${speechModel},${summaryModel},${speechProvider},${summaryProvider})
      on conflict (organization_id) do update set transcript=excluded.transcript,summary=excluded.summary,
        speech_model=excluded.speech_model,summary_model=excluded.summary_model,
        speech_provider=excluded.speech_provider,summary_provider=excluded.summary_provider`;
    await tx`delete from audio_note where organization_id=${org} and state='pending'
      and not ((show_transcript and ${transcript}) or (show_summary and ${summary}))`;
    await tx`update audio_note set show_transcript=show_transcript and ${transcript},
      show_summary=show_summary and ${summary} where organization_id=${org} and state='pending'`;
  });
  return Response.json({ ...settings, credentials: await audioCredentialStatuses(org) });
});
