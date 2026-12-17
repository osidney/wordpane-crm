import { expect, it, vi, afterEach } from "vitest";
import { waitForAudio } from "@/server/ai/team-transcript";
const note = {
  message_id: "1",
  transcript: "Olá",
  state: "pending",
  show_transcript: true,
};
afterEach(() => {
  vi.useRealTimers();
});
it("aguarda a transcrição sem esperar o resumo", async () => {
  vi.useFakeTimers();
  const read = vi
    .fn()
    .mockResolvedValueOnce([{ ...note, transcript: null }])
    .mockResolvedValue([note]);
  const result = waitForAudio(["1"], read);
  await vi.advanceTimersByTimeAsync(750);
  expect(await result).toBe("");
  expect(read).toHaveBeenCalledTimes(2);
});
it("bloqueia lotes com áudios faltantes ou temporários", async () => {
  expect(await waitForAudio(["1", "2"], async () => [note])).toContain(
    "sem transcrição",
  );
  expect(
    await waitForAudio(["1"], async () => [
      { ...note, show_transcript: false },
    ]),
  ).toContain("sem transcrição");
  expect(
    await waitForAudio(["1"], async () => [
      { ...note, transcript: null, state: "failed" },
    ]),
  ).toContain("Não foi possível");
});
it("limita a espera e informa o motivo", async () => {
  vi.useFakeTimers();
  const result = waitForAudio(["1"], async () => [
    { ...note, transcript: null },
  ]);
  await vi.advanceTimersByTimeAsync(6000);
  expect(await result).toContain("pendente");
});
