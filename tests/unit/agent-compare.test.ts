import { describe, it, expect } from "vitest";
import {
  comparisonRequest,
  assessRun,
  suiteSchema,
} from "../../src/lib/agent-compare";
import {
  configSchema,
  route,
  sceneSchema,
  type Agent,
  type Output,
} from "../../src/lib/agent-team";
const profile: Agent = {
  id: "a",
  name: "Lia",
  enabled: false,
  cost: 0,
  role: "SAC",
  tone: "",
  instructions: "",
  knowledge: "",
  model: "",
  permissions: [],
  policy: { days: [] },
};
const result: Output = {
  action: "none",
  reply: "Olá",
  summary: "",
  detail: "",
};
describe("comparação de agentes", () => {
  it("isola a escala e mantém o perfil intacto", () => {
    const r = comparisonRequest(profile, "Quanto custa?");
    expect(
      route(configSchema.parse(r.config), sceneSchema.parse(r.scene)).agent?.id,
    ).toBe("a");
    expect(profile.enabled).toBe(false);
    expect(profile.policy?.days).toEqual([]);
  });
  it("recusa lotes vazios, longos e formatos inválidos", () => {
    const c = { text: "Olá", expected: "human" };
    for (const cases of [
      [],
      Array(6).fill(c),
      [{ ...c, text: " " }],
      [{ ...c, expected: "other" }],
    ])
      expect(suiteSchema.safeParse({ minimum: 80, cases }).success).toBe(false);
  });
  it("exige ação e nota, mesmo quando a meta é zero", () => {
    expect(assessRun({ result, reason: "", score: 0 }, "none", 0).pass).toBe(
      true,
    );
    expect(assessRun({ result, reason: "", score: null }, "any", 0).pass).toBe(
      false,
    );
    expect(assessRun({ result, reason: "", score: 95 }, "task", 70).pass).toBe(
      false,
    );
    expect(assessRun({ result, reason: "", score: 70 }, "any", 71).pass).toBe(
      false,
    );
  });
  it("avalia ações do plano e transferências explícitas", () => {
    const plan: Output["plan"] = [
      { action: "task", detail: "a" },
      { action: "qualify", detail: "b" },
    ];
    expect(
      assessRun(
        { result: { ...result, plan }, reason: "", score: 90 },
        "task",
        90,
      ).pass,
    ).toBe(true);
    expect(
      assessRun(
        { result: { ...result, plan }, reason: "", score: 90 },
        "none",
        90,
      ).pass,
    ).toBe(false);
    expect(
      assessRun({ reason: "Cliente pediu atendimento humano" }, "human", 90)
        .pass,
    ).toBe(true);
    expect(assessRun({ reason: "Falha" }, "human", 90).pass).toBe(false);
  });
});
