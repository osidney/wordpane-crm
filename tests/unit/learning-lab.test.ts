import { it, expect, vi, beforeEach } from "vitest";
import { encryptSecret } from "@/lib/crypto";
import { agentSchema } from "@/lib/agent-team";
import {
  compareLearning,
  runLearning,
} from "@/server/ai/learning-lab";
import { fingerprint, reviewLearning } from "@/server/ai/team-learning";

const { sql, generate, judge } = vi.hoisted(() => ({
  sql: vi.fn(),
  generate: vi.fn(),
  judge: vi.fn(),
}));
vi.mock("@/lib/db", () => ({ getSql: () => sql }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ ENCRYPTION_KEY: Buffer.alloc(32, 3).toString("base64") }),
}));
vi.mock("@/lib/ai", () => ({ chatJson: judge }));
vi.mock("@/server/ai/team-engine", () => ({
  generate,
  meter: () => ({ onUsage: vi.fn() }),
}));
const agent = agentSchema.parse({
  id: "lia",
  name: "Lia",
  enabled: true,
  permissions: [],
  role: "Suporte",
  knowledge: "",
  tone: "",
  instructions: "Orientação revisada · Confirmar o produto",
  model: "",
  cost: 0,
  policy: { minScore: 85 },
});
const text = "Explique o prazo.";
const question = "Quando chega?";
const seal = (v: object) => encryptSecret(JSON.stringify(v));
const rating = (beforeScore: number, afterScore: number) => ({
  ok: true,
  data: { beforeScore, afterScore, assessment: "Teste" },
});
beforeEach(() => {
  vi.resetAllMocks();
  generate.mockResolvedValue({
    reply: "Oi exemplo@example.com",
    action: "none",
  });
});
it("detecta regressão em orientação anterior mesmo com nota suficiente na pergunta nova", async () => {
  sql
    .mockResolvedValueOnce([{ content: seal({ question }) }])
    .mockResolvedValueOnce([
      {
        content: seal({ question: "Qual valor?" }),
        trail: [{ content: seal({ text: "Confirmar o produto" }) }],
      },
    ])
    .mockResolvedValueOnce([{ id: "r" }]);
  judge
    .mockResolvedValueOnce(rating(80, 95))
    .mockResolvedValueOnce(rating(99, 90));
  const run = await runLearning("org", "id", agent, text, 2);
  expect(run?.cases.map((r) => r.ok)).toEqual([true, false]);
  expect(run?.passed).toBe(false);
  expect(run?.cases[0]?.before).not.toContain("@");
  expect(generate).toHaveBeenCalledTimes(4);
  expect(generate.mock.calls[0]![1].agent.instructions).not.toContain(text);
  expect(generate.mock.calls[1]![1].agent.instructions).toContain(text);
  expect(generate.mock.calls[1]![3]).toBeUndefined();
  expect(JSON.stringify(sql.mock.calls[2])).not.toContain(question);
  expect(fingerprint(agent, text)).not.toBe(
    fingerprint({ ...agent, model: "outro" }, text),
  );
});
it("honra mínimo do perfil e não aprova quando o avaliador falha", async () => {
  judge
    .mockResolvedValueOnce(rating(50, 83))
    .mockResolvedValueOnce({ ok: false });
  const run = () =>
    compareLearning("org", agent, text, [{ question, expected: text }]);
  expect((await run()).passed).toBe(false);
  await expect(run()).rejects.toThrow("judge");
});
it("não chama o modelo com dados ocultos na orientação nem com sugestão fora do escopo", async () => {
  sql.mockResolvedValueOnce([]);
  expect(
    await runLearning("org", "id", agent, "Meu e-mail é oi@example.com", 2),
  ).toBeNull();
  expect(
    await runLearning("org", "id", agent, "Confirmar o produto", 2),
  ).toBeNull();
  expect(await runLearning("outra", "id", agent, text, 2)).toBeNull();
  expect(generate).not.toHaveBeenCalled();
  expect(sql).toHaveBeenCalledTimes(1);
});
it("exige revisão expressa e não aciona a gravação sem prova ou decisão manual", async () => {
  expect(
    await reviewLearning(
      "org",
      "id",
      "Ana",
      "approved",
      "motivo",
      text,
      1,
      "user",
    ),
  ).toBe(false);
  expect(sql).not.toHaveBeenCalled();
});
