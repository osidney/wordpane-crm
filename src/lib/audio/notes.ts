import { z } from "zod";
export const audioProviders = ["openrouter", "openai"] as const;
export type AudioProvider = (typeof audioProviders)[number];
export const audioProviderLabels = { openrouter: "OpenRouter", openai: "OpenAI" } as const;
export const audioDefaultModels = {
  openrouter: { speechModel: "openai/whisper-large-v3-turbo", summaryModel: "mistralai/mistral-nemo" },
  openai: { speechModel: "gpt-4o-mini-transcribe", summaryModel: "gpt-4.1-mini" },
};
const modelId = z.string().trim().max(180).regex(/^[\w.:/-]+$/, "Informe o identificador do modelo.");
const token = z.string().trim().min(8).max(4096);
export const audioSettings = z.object({
  transcript: z.boolean(),
  summary: z.boolean(),
  speechProvider: z.enum(audioProviders),
  summaryProvider: z.enum(audioProviders),
  speechModel: modelId,
  summaryModel: modelId,
});
export const audioSettingsPut = audioSettings.extend({
  tokens: z.object({ openai: token.optional(), openrouter: token.optional() }).optional(),
});
export type AudioSettings = z.infer<typeof audioSettings>;
export type AudioSettingsView = AudioSettings & {
  centralTranscript?:string;
  credentials: Record<AudioProvider, { last4: string; source: "audio" | "agent" | "environment" } | null>;
};
export const defaultAudioSettings: AudioSettings = {
  transcript: false,
  summary: false,
  speechProvider: "openrouter",
  summaryProvider: "openrouter",
  ...audioDefaultModels.openrouter,
};

export type AudioNote = {
  id: string;
  transcript: string | null;
  summary: string | null;
  state: "pending" | "done" | "failed";
  error: string | null;
};
export function audioFormat(mime: string | null, bytes: Buffer) {
  const formats: Record<string, string> = {
    "audio/ogg": "ogg",
    "application/ogg": "ogg",
    "audio/opus": "ogg",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/mp4": "m4a",
    "audio/x-m4a": "m4a",
    "audio/aac": "aac",
    "audio/flac": "flac",
    "audio/x-flac": "flac",
    "audio/webm": "webm",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
  };
  if (bytes.toString("ascii", 0, 4) === "OggS") return "ogg";
  return formats[(mime || "").split(";")[0]!.trim().toLowerCase()] || null;
}
