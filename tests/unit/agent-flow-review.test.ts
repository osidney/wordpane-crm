import { describe, it, expect } from "vitest";
import { configSchema, route, type Team, type Rule } from "@/lib/agent-team";
import { reviewFlow } from "@/lib/agent-flow-review";

function fixture(first: Partial<Rule> = {}, second: Partial<Rule> = {}): Team {
  const base = {
    channel: "",
    funnel: "",
    stage: "",
    from: 0,
    until: 24,
    enabled: true,
    keywords: "",
  };
  return configSchema.parse({
    enabled: true,
    channels: { wa: "auto", ig: "copilot", chat: "human" },
    agents: ["a", "b"].map((id) => ({
      id,
      name: id,
      role: "Pré-vendas",
      enabled: true,
      model: "",
      tone: "",
      instructions: "",
      knowledge: "",
      cost: 0,
      permissions: [],
    })),
    rules: [
      { ...base, id: "one", agent: "a", priority: 1, ...first },
      {
        ...base,
        id: "two",
        agent: "b",
        priority: 2,
        keywords: "oferta",
        ...second,
      },
    ],
    links: [],
  });
}

describe("Revisão do fluxo de entrada", () => {
  it("aponta a regra encoberta na mesma ordem usada na entrada, sem alterar o rascunho", () => {
    const t = fixture(
      { city: "São Luís" },
      { city: "sao luis", channel: "wa", leadPriority: "alta", stage: "novo" },
    );
    t.rules.reverse();
    expect(reviewFlow(t)).toEqual([
      {
        ruleId: "two",
        severity: "warning",
        message: expect.stringContaining("regra 1"),
      },
    ]);
    expect(t.rules[0]!.id).toBe("two");
    expect(
      route(t, {
        channel: "wa",
        city: "São Luís",
        leadPriority: "alta",
        stage: "novo",
        funnel: "",
        hour: 15,
        previous: "",
        text: "oferta",
      }).agent?.id,
    ).toBe("a");
  });
  it.each([
    { channel: "ig" },
    { stage: "novo" },
    { funnel: "vendas" },
    { leadPriority: "alta" as const },
    { city: "Caxias" },
    { keywords: "outra" },
    { enabled: false },
  ])("não presume cobertura de condição mais ampla %j", (patch) => {
    expect(reviewFlow(fixture(patch))).toEqual([]);
  });
  it("considera madrugada, limites exclusivos e sobreposição parcial", () => {
    const night = { from: 21, until: 6 };
    expect(reviewFlow(fixture(night, { from: 23, until: 2 }))).toHaveLength(1);
    expect(reviewFlow(fixture(night, { from: 5, until: 7 }))).toHaveLength(0);
    expect(
      reviewFlow(fixture(night, { from: 6, until: 21, priority: 1 })),
    ).toHaveLength(0);
    expect(
      reviewFlow(fixture(night, { from: 5, until: 7, priority: 1 }))[0]
        ?.message,
    ).toContain("Mesma prioridade");
  });
  it("considera dias de trabalho e folgas dos dois destinos", () => {
    const t = fixture();
    t.agents[0]!.policy = { days: [1], exceptions: ["2026-12-14"] };
    expect(reviewFlow(t)).toEqual([]);
    t.agents[1]!.policy = { days: [1] };
    expect(reviewFlow(t)).toEqual([]);
    t.agents[1]!.policy.exceptions = ["2026-12-14"];
    expect(reviewFlow(t)).toHaveLength(1);
    t.agents[1]!.policy.days = [2];
    t.rules[1]!.priority = 1;
    expect(reviewFlow(t)).toEqual([]);
  });
  it("ignora regras pausadas e agentes indisponíveis como bloqueadores", () => {
    const t = fixture();
    t.agents[0]!.enabled = false;
    expect(reviewFlow(t)).toEqual([
      expect.objectContaining({ ruleId: "one", severity: "error" }),
    ]);
    t.rules[0]!.enabled = false;
    t.agents[1]!.policy = { days: [] };
    expect(reviewFlow(t)).toEqual([
      expect.objectContaining({ ruleId: "two", severity: "error" }),
    ]);
  });
  it("distingue atendimento humano por regra de uma conexão sem IA", () => {
    expect(
      reviewFlow(
        fixture({ agent: "human", channel: "wa" }, { channel: "wa" }),
      )[0]?.ruleId,
    ).toBe("two");
    for (const channel of ["chat", "unconfigured"]) {
      const t = fixture({ channel }, { channel: "ig" });
      expect(reviewFlow(t)).toEqual([
        expect.objectContaining({ ruleId: "one", severity: "error" }),
      ]);
    }
  });
  it("evita empate em canais distintos e identifica intervalos vazios", () => {
    expect(
      reviewFlow(fixture({ channel: "wa" }, { channel: "ig", priority: 1 })),
    ).toEqual([]);
    expect(reviewFlow(fixture({ from: 5, until: 5 }))).toEqual([
      expect.objectContaining({ ruleId: "one", severity: "error" }),
    ]);
  });
});
