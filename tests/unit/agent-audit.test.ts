import { afterEach, expect, it, vi } from "vitest";
import { runAudit, auditCandidates } from "@/lib/agent-audit";
afterEach(() => {
  vi.unstubAllGlobals();
});
const audit = {
  risk: "alto",
  finding: "Revisar",
  recommendation: "Checar regras",
} as const;
it("seleciona até cinco decisões ainda não avaliadas do filtro", () => {
  const rows = "abcdefgh".split("").map((id) => ({ id }));
  expect(
    auditCandidates(rows, { b: audit }, { d: "Sem texto" }).map((t) => t.id),
  ).toEqual(["a", "c", "e", "f", "g"]);
});
it("preserva resultados e interrompe sem repetir ao atingir o limite", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json(audit))
    .mockResolvedValueOnce(
      Response.json({ error: { message: "Aguarde" } }, { status: 429 }),
    );
  vi.stubGlobal("fetch", request);
  const save = vi.fn();
  await expect(
    runAudit(["a", "a", "b", "c"], new AbortController().signal, vi.fn(), save),
  ).rejects.toThrow("Aguarde");
  expect(request).toHaveBeenCalledTimes(2);
  expect(save).toHaveBeenCalledWith("a", audit);
  expect(request.mock.calls[1]?.[1].body).toBe(
    JSON.stringify({ op: "audit", id: "b" }),
  );
});
it("pula apenas registros sem texto e respeita cancelamento", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json(
        { error: { code: "empty", message: "Sem texto" } },
        { status: 422 },
      ),
    )
    .mockResolvedValueOnce(Response.json(audit));
  vi.stubGlobal("fetch", request);
  const controller = new AbortController();
  const save = vi.fn((id: string) => {
    if (id === "b") controller.abort();
  });
  await runAudit(["a", "b", "c"], controller.signal, vi.fn(), save);
  expect(save.mock.calls).toEqual([
    ["a", "Sem texto"],
    ["b", audit],
  ]);
  expect(request).toHaveBeenCalledTimes(2);
});
it("recusa lotes excessivos antes de chamar o modelo", async () => {
  const request = vi.fn();
  vi.stubGlobal("fetch", request);
  await expect(
    runAudit(
      "abcdef".split(""),
      new AbortController().signal,
      vi.fn(),
      vi.fn(),
    ),
  ).rejects.toThrow("tamanho");
  expect(request).not.toHaveBeenCalled();
});
