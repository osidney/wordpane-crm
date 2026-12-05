import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  sql: vi.fn(),
  credential: vi.fn(),
  ensureAsset: vi.fn(),
  readAsset: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: () => mocks.sql }));
vi.mock("@/server/ai/audio-credentials", () => ({
  audioCredential: mocks.credential,
  audioBaseUrls: { openai: "https://api.openai.com/v1", openrouter: "https://openrouter.ai/api" },
}));
vi.mock("@/server/whatsapp/media", () => ({
  ensureAssetAvailable: mocks.ensureAsset,
  leerAdjunto: mocks.readAsset,
}));

import { processNextAudioNote } from "@/server/ai/audio-notes";

describe("provedores independentes para áudio", () => {
  afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); });

  it.each([
    { speech: "openai", summary: "openrouter", speechModel: "gpt-4o-mini-transcribe", summaryModel: "mistralai/mistral-nemo" },
    { speech: "openrouter", summary: "openai", speechModel: "openai/whisper-large-v3-turbo", summaryModel: "gpt-5" },
  ] as const)("transcreve com $speech e resume com $summary", async (row) => {
    mocks.sql
      .mockResolvedValueOnce([{
        organization_id: "org",
        message_id: "msg",
        speech_provider: row.speech,
        summary_provider: row.summary,
        speech_model: row.speechModel,
        summary_model: row.summaryModel,
        show_summary: true,
      }])
      .mockResolvedValueOnce([{ media_asset_id: "audio-1" }])
      .mockResolvedValueOnce([{ show_summary: true }])
      .mockResolvedValueOnce([]);
    mocks.ensureAsset.mockResolvedValue({ kind: "audio", fetchStatus: "available" });
    mocks.readAsset.mockResolvedValue({ data: Buffer.from("OggS"), asset: { mimeType: "audio/ogg" } });
    mocks.credential.mockImplementation(async (_org: string, provider: string) => ({ token: `key-for-${provider}` }));

    const providerResponse = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ text: "Quero reagendar a reunião." }))
      .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: "Cliente quer reagendar." } }] }));
    vi.stubGlobal("fetch", providerResponse);

    expect(await processNextAudioNote()).toBe(true);
    expect(mocks.credential.mock.calls).toEqual([["org", row.speech], ["org", row.summary]]);
    const [speechUrl, speechRequest] = providerResponse.mock.calls[0]!;
    const [summaryUrl, summaryRequest] = providerResponse.mock.calls[1]!;
    expect(speechRequest?.headers).toMatchObject({ Authorization: `Bearer key-for-${row.speech}` });
    expect(summaryRequest?.headers).toMatchObject({ Authorization: `Bearer key-for-${row.summary}` });

    if (row.speech === "openai") {
      expect(speechUrl).toBe("https://api.openai.com/v1/audio/transcriptions");
      expect(speechRequest?.body).toBeInstanceOf(FormData);
      expect((speechRequest?.body as FormData).get("model")).toBe(row.speechModel);
      expect((speechRequest?.body as FormData).get("file")).toMatchObject({ name: "audio.ogg" });
    } else {
      expect(speechUrl).toBe("https://openrouter.ai/api/v1/audio/transcriptions");
      expect(JSON.parse(speechRequest?.body as string)).toEqual({
        model: row.speechModel, input_audio: { format: "ogg", data: "T2dnUw==" },
      });
    }
    expect(summaryUrl).toBe((row.summary === "openai" ? "https://api.openai.com" : "https://openrouter.ai/api") + "/v1/chat/completions");
    const summary = JSON.parse(summaryRequest?.body as string);
    expect(summary.model).toBe(row.summaryModel);
    expect(summary.messages[1].content).toBe("Quero reagendar a reunião.");
    expect(Object.hasOwn(summary, "max_completion_tokens")).toBe(row.summary === "openai");
    expect(Object.hasOwn(summary, "max_tokens")).toBe(row.summary === "openrouter");
    expect(mocks.sql.mock.calls.at(-1)?.[1]).toBe("Cliente quer reagendar.");
  });
});
