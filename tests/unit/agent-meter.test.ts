import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { measured, BudgetDenied } from "@/server/ai/meter";
import { chatJson } from "@/lib/ai";
import type { Agent } from "@/lib/agent-team";
import { z } from "zod";
const { reserve, finish } = vi.hoisted(() => ({
  reserve: vi.fn(),
  finish: vi.fn(),
}));
vi.mock("@/server/ai/team-budget", () => ({
  reserveUsage: reserve,
  finishUsage: finish,
}));
vi.mock("@/lib/ai/provider", () => ({
  resolveAiProvider: async () => ({
    ok: true,
    provider: { baseUrl: "https://model.test", model: "test", token: "fake" },
  }),
}));
vi.mock("@/server/ai/credentials", () => ({
  marcarEstadoPorRespuesta: vi.fn(),
}));
const agent = {
  id: "agent",
  cost: 1,
  policy: { monthlyBudget: 15, inputRate: 10, outputRate: 20 },
} as Agent;
const context = {
  org: "tenant",
  execution: "turn:x",
  agent,
  kind: "generation",
  channel: "wa:1",
  model: "model",
  provider: "api.test",
  tokenRates: true,
};
beforeEach(() => {
  vi.stubEnv("AGENT_METER_TEST", "yes");
  reserve.mockReset().mockResolvedValue(true);
  finish.mockReset().mockResolvedValue(undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("não consulta o provedor sem reserva", async () => {
  reserve.mockResolvedValue(false);
  const call = vi.fn();
  await expect(measured(context, call)).rejects.toThrow(BudgetDenied);
  expect(call).not.toHaveBeenCalled();
  expect(finish).not.toHaveBeenCalled();
});
it("reconcilia falha sem uso, tarifa ausente e tarefa local", async () => {
  await expect(
    measured(context, async () => {
      throw Error("failed");
    }),
  ).rejects.toThrow("failed");
  expect(finish).toHaveBeenCalledWith(
    expect.objectContaining({ cost: null, failed: true }),
  );
  await measured({ ...context, tokenRates: false }, async (record) =>
    record(15, 15),
  );
  expect(finish).toHaveBeenLastCalledWith(
    expect.objectContaining({ cost: null, failed: false }),
  );
  await measured(
    { ...context, kind: "index", provider: "local" },
    async () => true,
  );
  expect(finish).toHaveBeenLastCalledWith(
    expect.objectContaining({ cost: 0, estimate: 0 }),
  );
});
it("registra cada tentativa com ID distinto e preserva o turno", async () => {
  const reply = (content: string) =>
    Response.json({
      choices: [{ message: { content } }],
      usage: { prompt_tokens: 100, completion_tokens: 50 },
    });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(reply("invalid"))
      .mockResolvedValueOnce(reply('{"ok":true}')),
  );
  const result = await chatJson(z.object({ ok: z.boolean() }), [], {
    organizationId: "tenant",
    usageContext: context,
  });
  expect(result.ok).toBe(true);
  expect(reserve).toHaveBeenCalledTimes(2);
  expect(finish).toHaveBeenCalledTimes(2);
  expect(finish).toHaveBeenCalledWith(
    expect.objectContaining({
      id: expect.stringMatching(/^turn:x:/),
      org: "tenant",
      agent: "agent",
      channel: "wa:1",
      limit: 15,
      cost: 0.002,
    }),
  );
  expect(reserve.mock.calls[0]![0].id).not.toBe(reserve.mock.calls[1]![0].id);
});
