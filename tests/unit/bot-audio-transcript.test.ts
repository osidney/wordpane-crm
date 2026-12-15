import { afterEach, describe, expect, it, vi } from "vitest";
const fixtures = vi.hoisted(() => ({
  sql: vi.fn(),
  credential: vi.fn(),
  transcribe: vi.fn(),
  provider: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: () => fixtures.sql }));
vi.mock("@/lib/ai/provider", () => ({ resolveAiProvider: fixtures.provider }));
vi.mock("@/server/ai/audio-credentials", () => ({ audioCredential: fixtures.credential }));
vi.mock("@/server/ai/audio-notes", () => ({ transcribeAudioAsset: fixtures.transcribe }));

import { agentAudioTranscript } from "@/server/bot/audio-transcript";

describe("transcrição para o agente", () => {
  afterEach(() => { vi.resetAllMocks(); vi.useRealTimers(); });

  it("espera e reaproveita o trabalho da fila de áudio", async () => {
    vi.useFakeTimers();
    fixtures.sql
      .mockResolvedValueOnce([{ active: true, state: "pending", id: "msg" }])
      .mockResolvedValueOnce([{ transcript: "Preciso reagendar.", state: "pending" }]);
    const processing = agentAudioTranscript("org", "ma_audio");
    await vi.advanceTimersByTimeAsync(1000);
    expect(await (await processing).json()).toEqual({ transcript: "Preciso reagendar." });
    expect(fixtures.transcribe).not.toHaveBeenCalled();
  });

  it("usa o provedor e o modelo de áudio configurados", async () => {
    fixtures.sql.mockResolvedValueOnce([{ active: true, state: "done", conversation_id: "thread", provider: "openrouter", model: "openai/whisper-large-v3-turbo" }]);
    fixtures.credential.mockResolvedValueOnce({ token: "simulada" });
    fixtures.transcribe.mockResolvedValueOnce("Quero confirmar.");
    const response = await agentAudioTranscript("org", "ma_audio");
    expect(await response.json()).toEqual({ transcript: "Quero confirmar." });
    expect(fixtures.transcribe).toHaveBeenCalledWith("org", "ma_audio", "openrouter", "openai/whisper-large-v3-turbo", 25_000, "thread");
  });

  it("ignora a transcrição quando a conversa está com a IA pausada", async () => {
    fixtures.sql.mockResolvedValueOnce([{ active: false, transcript: "texto" }]);
    expect((await agentAudioTranscript("org", "ma_audio")).status).toBe(409);
    expect(fixtures.transcribe).not.toHaveBeenCalled();
  });
});
