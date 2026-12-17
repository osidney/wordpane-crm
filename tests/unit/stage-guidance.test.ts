import { it, expect, vi } from "vitest";
import { stageGuidance } from "@/server/ai/stage-guidance";
import type { Agent } from "@/lib/agent-team";
const { read, policy } = vi.hoisted(() => ({ read: vi.fn(), policy: vi.fn() }));
vi.mock("@/lib/db", () => ({ getSql: () => read }));
vi.mock("@/server/bot/stage", () => ({ siguientesDelLead: policy }));
const a = {
  permissions: ["stage", "ficha"],
  policy: { automatic: ["stage"], destinations: ["s2"] },
} as Agent;
it("orienta o modelo com nome, ID e critérios do funil", async () => {
  read.mockResolvedValue([{ name: "Novo", tools: ["etapa"] }]);
  policy.mockResolvedValue({
    nextStages: [{ id: "s2", name: "Qualificação" }],
    automation: {
      mode: "automatic",
      rules: [
        { stageId: "s2", required: ["interesse"], missing: ["interesse"] },
      ],
    },
  });
  expect(await stageGuidance("org", "s1", a, {})).toMatchObject({
    atual: "Novo",
    proximas: [
      {
        id: "s2",
        nome: "Qualificação",
        faltantes: ["interesse"],
        destinoAutomatico: true,
      },
    ],
  });
  const r = await stageGuidance(
    "org",
    "s1",
    { ...a, permissions: ["stage"], policy: {} },
    { interesse: "privado" },
  );
  expect(r?.proximas[0]?.faltantes).toBeUndefined();
  expect(r?.proximas[0]?.destinoAutomatico).toBe(false);
  expect(policy).toHaveBeenLastCalledWith("org", "s1", {});
});
it("ignora conversas sem etapa, sem permissão ou com ferramenta geral desligada", async () => {
  read.mockResolvedValue([{ name: "Novo", tools: [] }]);
  expect(await stageGuidance("org", "", a)).toBeUndefined();
  expect(
    await stageGuidance("org", "s1", { ...a, permissions: [] }),
  ).toBeUndefined();
  expect(await stageGuidance("org", "s1", a)).toBeUndefined();
});
