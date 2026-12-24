import {assigned} from "./center";
import { apiRoot, last4, OPENAI_BASE_URL, OPENROUTER_BASE_URL } from "@/lib/ai/presets";
import { envAiProvider } from "@/lib/ai/provider";
import { defaultAudioSettings, type AudioProvider, type AudioSettings, type AudioSettingsView } from "@/lib/audio/notes";
import { decryptSecret } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { getAiCredentialSecret } from "./credentials";

export const audioBaseUrls = { openai: OPENAI_BASE_URL, openrouter: OPENROUTER_BASE_URL };
type Credential = NonNullable<AudioSettingsView["credentials"][AudioProvider]> & { token: string };

export async function audioCredential(org: string, provider: AudioProvider): Promise<Credential | null> {
  const [row] = await getSql()`
    select token_cipher, token_iv, token_tag, token_last4 from audio_note_credential
    where organization_id=${org} and provider=${provider}`;
  if (row) {
    return {
      token: decryptSecret({ cipher: row.token_cipher, iv: row.token_iv, tag: row.token_tag }),
      last4: row.token_last4,
      source: "audio",
    };
  }
  const canonicalBase = apiRoot(audioBaseUrls[provider]);
  const agent = await getAiCredentialSecret(org);
  if (agent?.status === "active" && apiRoot(agent.baseUrl) === canonicalBase) {
    return { token: agent.token, last4: agent.tokenLast4, source: "agent" };
  }
  const environment = provider === "openrouter" ? envAiProvider() : null;
  if (environment && apiRoot(environment.baseUrl) === canonicalBase) {
    return { token: environment.token, last4: last4(environment.token), source: "environment" };
  }
  return null;
}

export async function audioCredentialStatuses(org: string): Promise<AudioSettingsView["credentials"]> {
  function publicStatus(credential: Credential | null) {
    return credential && { last4: credential.last4, source: credential.source };
  }
  const [openai, openrouter] = await Promise.all([audioCredential(org, "openai"), audioCredential(org, "openrouter")]);
  return { openai: publicStatus(openai), openrouter: publicStatus(openrouter) };
}

export async function audioSettingsView(org: string): Promise<AudioSettingsView> {
  const [[settings], credentials] = await Promise.all([
    getSql()<AudioSettings[]>`
      select transcript, summary, speech_model as "speechModel", summary_model as "summaryModel",
        speech_provider as "speechProvider", summary_provider as "summaryProvider"
      from audio_note_settings where organization_id=${org}`,
    audioCredentialStatuses(org),
  ]);
  const route=await assigned(org,"audio");
  return { ...(settings ?? defaultAudioSettings), ...(route?{centralTranscript:route.model}:{}), credentials };
}
