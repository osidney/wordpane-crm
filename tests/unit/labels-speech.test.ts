import { EventEmitter } from "node:events";
import { describe, it, expect, afterEach, vi } from "vitest";
import { matchesLabels, termsFor } from "@/lib/contact-labels";
import { planSpokenReply } from "@/lib/audio/reply-speech";
import { voiceDefaults } from "@/lib/audio/voice-settings";
import { speak } from "@/server/ai/speech";
const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/server/ai/center", () => ({
  readCenter: read,
  unpack: (c: object) => ({
    ...c,
    baseUrl: "https://test.invalid/api",
    token: "fixture",
  }),
}));
vi.mock("@/server/ai/voice-provider", () => ({
  VoiceProviderError: class extends Error {},
}));
vi.mock("@/server/whatsapp/nota-de-voz", () => ({
  MIME_NOTA_DE_VOZ: "audio/ogg; codecs=opus",
}));
vi.mock("node:child_process", () => ({
  spawn: () => {
    const stdout = new EventEmitter(),
      stdin = new EventEmitter(),
      proc = new EventEmitter();
    return Object.assign(proc, {
      stdout,
      stdin: Object.assign(stdin, {
        end: () => {
          stdout.emit(
            "data",
            Buffer.from(
              "OggSOpusHead\\x01\\x01".replaceAll(
                "\\x01",
                String.fromCharCode(1),
              ),
            ),
          );
          proc.emit("close", 0);
        },
      }),
    });
  },
}));
afterEach(() => vi.unstubAllGlobals());
describe("etiquetas", () => {
  it("normaliza termos sem remover frases", () =>
    expect(termsFor(" Eu quero ,curso, eu quero, ")).toEqual([
      "eu quero",
      "curso",
    ]));
  it("combina filtros por interseção", () => {
    expect(matchesLabels(["a"], ["a", "b"])).toBe(false);
    expect(matchesLabels(["b", "a"], ["a", "b"])).toBe(true);
    expect(matchesLabels(undefined, [])).toBe(true);
  });
});
const input = {
  incomingAudio: true,
  spokeBefore: true,
  agent: "Ana",
  text: "Quero falar com a equipe",
};
it("não permite voz por etiqueta sem decisão explícita do servidor", () => {
  expect(
    planSpokenReply({
      ...input,
      settings: { ...voiceDefaults, mode: "label" },
    }),
  ).toBeNull();
});
it.each(["O código é 1234.", "O valor é R$ 50.", "Abra https://example.org"])(
  "mantém cópia em texto para %s",
  (text) => {
    expect(
      planSpokenReply({
        ...input,
        text,
        settings: { ...voiceDefaults, mode: "always", output: "audio" },
      })?.sendWritten,
    ).toBe(true);
  },
);
it.each(["google", "openrouter", "openai"] as const)(
  "envia voz apenas à conexão selecionada %s",
  async (provider) => {
    read.mockResolvedValue({
      settings: { connections: [{ id: "test", vendor: provider }] },
    });
    const request = vi
      .fn()
      .mockResolvedValue(
        Response.json({
          candidates: [
            { content: { parts: [{ inlineData: { data: "AQI=" } }] } },
          ],
        }),
      );
    vi.stubGlobal("fetch", request);
    const config = {
      provider,
      connection: "test",
      model: "modelo",
      voiceId: "voz",
    };
    await expect(
      speak("org", { ...config, connection: "outro" }, "olá"),
    ).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
    await expect(speak("org", config, "olá")).resolves.toMatchObject({
      mimeType: "audio/ogg; codecs=opus",
    });
    const [url, options] = request.mock.calls[0]!;
    expect(url).toContain(
      provider === "google" ? ":generateContent" : "/audio/speech",
    );
    expect(
      options.headers[
        provider === "google" ? "x-goog-api-key" : "Authorization"
      ],
    ).toContain("fixture");
    expect(options.body).toContain("olá");
    expect(options.body).not.toContain("fixture");
  },
);
