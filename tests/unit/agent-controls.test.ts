import { expect, it } from "vitest";
import {
  budgetStatus,
  missingPrice,
  rankAgents,
  splitReply,
} from "@/lib/agent-controls";
import { outputSchema, type Agent } from "@/lib/agent-team";
const agent: Agent = {
  id: "lia",
  name: "Lia",
  role: "Atendimento",
  permissions: ["history"],
  instructions: "",
  model: "",
  cost: 0,
  knowledge: "",
  enabled: true,
  tone: "",
  policy: { monthlyBudget: 100 },
};
it("avisa aos 80%, para ao atingir o orçamento e aceita perfil sem limite", () => {
  expect(budgetStatus(agent, 79.99)).toBe("normal");
  expect(budgetStatus(agent, 80)).toBe("warning");
  expect(budgetStatus(agent, 100)).toBe("reached");
  expect(budgetStatus({ ...agent, policy: {} }, 500)).toBe("off");
  expect(missingPrice(agent)).toBe(true);
  expect(missingPrice({ ...agent, cost: 0.09 })).toBe(false);
  expect(
    missingPrice({
      ...agent,
      policy: { ...agent.policy, inputRate: 0.1, outputRate: 0.3 },
    }),
  ).toBe(false);
});
it("divide por frases sem perder conteúdo, preservando links e blocos de código", () => {
  const phrase =
    "Veja o site https://example.org/ajuda e escolha uma das opções disponíveis para sua equipe de vendas.";
  const text = Array(12).fill(phrase).join(" ");
  const chunks = splitReply(text);
  expect(chunks).toHaveLength(3);
  expect(chunks.join(" ")).toBe(text);
  expect(splitReply(phrase)).toEqual([phrase]);
  expect(splitReply(String.fromCharCode(96).repeat(3) + text)).toHaveLength(1);
  expect(splitReply("a".repeat(1800))).toHaveLength(1);
});
it("classifica por ganhos e desempata por falhas, sem comparar registros humanos", () => {
  const row = { agent: "a", won: 3, threads: 6, failed: 2 };
  expect(
    rankAgents([
      row,
      { ...row, agent: null },
      { ...row, agent: "b", failed: 0 },
      { ...row, agent: "c", won: 4 },
    ]).map((r) => r.agent),
  ).toEqual(["c", "b", "a"]);
});
it("impede programar um retorno que seria cancelado na mesma sequência", () => {
  const first = { action: "followup", detail: "Retornar em 24h" };
  expect(
    outputSchema.safeParse({
      ...first,
      reply: "Certo",
      summary: "Resumo",
      plan: [first, { action: "stage", detail: "Proposta" }],
    }).success,
  ).toBe(false);
});
