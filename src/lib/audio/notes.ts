import { z } from "zod";
const model = z
  .string()
  .trim()
  .max(180)
  .regex(/^[\w.-]+\/[\w.:-]+$/, "Informe o identificador completo do modelo.");
export const audioSettings = z.object({
  transcript: z.boolean(),
  summary: z.boolean(),
  speechModel: model,
  summaryModel: model,
});
export type AudioSettings = z.infer<typeof audioSettings>;
export const defaultAudioSettings: AudioSettings = {
  transcript: false,
  summary: false,
  speechModel: "openai/whisper-large-v3-turbo",
  summaryModel: "mistralai/mistral-nemo",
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
