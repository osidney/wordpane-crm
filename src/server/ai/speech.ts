import { spawn } from "node:child_process";
import { isOggOpusMono } from "@/lib/audio/ogg-opus";
import type { VoiceSettings } from "@/lib/audio/voice-settings";
import { MIME_NOTA_DE_VOZ } from "@/server/whatsapp/nota-de-voz";
import { readCenter, unpack } from "./center";
import { VoiceProviderError } from "./voice-provider";
type Selection = Pick<
  VoiceSettings,
  "provider" | "connection" | "voiceId" | "model" | "speed" | "style"
>;
export async function speechCredential(org: string, s: Selection) {
  const { settings } = await readCenter(org);
  const c = settings.connections.find(
    (v) => v.id === s.connection && v.vendor === s.provider,
  );
  if (!c || !["google", "openai", "openrouter"].includes(c.vendor))
    throw new VoiceProviderError(
      "Selecione uma conexão de voz válida na Central de IA.",
    );
  return unpack(c, s.model);
}
export function toOpus(input: Buffer, pcm: boolean, speed = 1) {
  return new Promise<Buffer>((resolve, reject) => {
    const fail = () =>
      reject(
        new VoiceProviderError(
          "Não foi possível converter o áudio para o WhatsApp.",
        ),
      );
    const proc = spawn(
      "ffmpeg",
      [
        "-hide_banner",
        "-loglevel",
        "error",
        "-protocol_whitelist",
        "pipe",
        ...(pcm ? ["-f", "s16le", "-ar", "24000", "-ac", "1"] : ["-f", "mp3"]),
        "-i",
        "pipe:0",
        "-vn",
        "-af",
        "atempo=" + speed,
        "-ac",
        "1",
        "-ar",
        "48000",
        "-c:a",
        "libopus",
        "-b:a",
        "32k",
        "-f",
        "ogg",
        "pipe:1",
      ],
      { timeout: 12000, stdio: ["pipe", "pipe", "ignore"] },
    );
    const chunks: Buffer[] = [];
    let size = 0;
    proc.on("error", fail);
    proc.stdin.on("error", fail);
    proc.stdout.on("data", (b: Buffer) => {
      size += b.length;
      if (size > 2097152) proc.kill();
      else chunks.push(b);
    });
    proc.on("close", (code) => {
      const data = Buffer.concat(chunks);
      if (code !== 0 || !isOggOpusMono(data)) fail();
      else resolve(data);
    });
    proc.stdin.end(input);
  });
}
export async function speak(org: string, s: Selection, text: string) {
  const p = await speechCredential(org, s),
    google = p.vendor === "google";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (google) headers["x-goog-api-key"] = p.token;
  else headers.Authorization = "Bearer " + p.token;
  const response = await fetch(
    p.baseUrl +
      (google
        ? "/models/" + encodeURIComponent(s.model) + ":generateContent"
        : "/audio/speech"),
    {
      method: "POST",
      headers,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify(
        google
          ? {
              contents: [
                {
                  parts: [
                    {
                      text:
                        (s.style ? s.style + "\n" : "") +
                        "Leia exatamente o texto a seguir em português brasileiro:\n" +
                        text,
                    },
                  ],
                },
              ],
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: s.voiceId },
                  },
                },
              },
            }
          : {
              model: s.model,
              input: text,
              voice: s.voiceId,
              response_format: "mp3",
              ...(s.style && p.vendor === "openai" && s.model.includes("gpt-4o")
                ? { instructions: s.style }
                : {}),
            },
      ),
    },
  );
  if (!response.ok || !response.body)
    throw new VoiceProviderError(
      "O provedor recusou a geração. Confira a voz, o modelo e os créditos.",
    );
  const reader = response.body.getReader(),
    chunks: Buffer[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > 20 * 1024 * 1024) {
      await reader.cancel();
      throw new VoiceProviderError("Áudio muito longo.");
    }
    chunks.push(Buffer.from(value));
  }
  const bytes = Buffer.concat(chunks);
  const source = google
    ? Buffer.from(
        JSON.parse(bytes.toString()).candidates[0].content.parts.find(
          (x: { inlineData?: unknown }) => x.inlineData,
        ).inlineData.data,
        "base64",
      )
    : bytes;
  return {
    data: await toOpus(source, google, s.speed),
    mimeType: MIME_NOTA_DE_VOZ,
    fileName: "voz.ogg",
  };
}
