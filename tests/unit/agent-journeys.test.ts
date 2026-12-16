import { describe, it, expect } from "vitest";
import {
  runJourney,
  simulateJourney,
  journeySchema,
  script,
  type Journey,
} from "@/lib/agent-journeys";
import { configSchema } from "@/lib/agent-team";
function build() {
  return configSchema.parse({
    enabled: true,
    channels: { wa: "auto", manual: "human", review: "copilot" },
    agents: ["Lia", "Caio", "Nina"].map((name) => ({
      name,
      id: name,
      enabled: true,
      model: "",
      cost: 0,
      tone: "",
      role: name,
      knowledge: "",
      instructions: "",
      permissions: [],
    })),
    rules: ["Caio", "Nina", "Lia"].map((agent, i) => ({
      id: agent,
      agent,
      channel: "",
      stage: "",
      funnel: "",
      from: 0,
      until: 24,
      keywords: ["proposta", "suporte", ""][i],
      priority: i + 1,
      enabled: true,
    })),
    links: [
      {
        id: "comercial",
        source: "Lia",
        target: "Caio",
        mode: "review",
        stage: "",
        keywords: "proposta",
      },
    ],
  });
}
const j: Journey = {
  ...script(0),
  date: "2026-12-14",
  funnel: "",
  stage: "",
  channel: "wa",
  hour: 10,
};
describe("Jornadas de atendimento", () => {
  it("percorre o atendimento, preserva aprovações e compara resultados esperados", () => {
    const t = build();
    const input = {
      ...j,
      turns: j.turns.map((turn, i) => ({
        ...turn,
        expected: ["Lia", "Nina", "human"][i]!,
      })),
    };
    const steps = runJourney(t, input);
    expect(steps.map((s) => s.target)).toEqual(["Lia", "Caio", "human"]);
    expect(steps.map((s) => s.passed)).toEqual([true, false, true]);
    expect(steps[1]?.review).toBe(true);
    expect(
      runJourney(t, journeySchema.parse(JSON.parse(JSON.stringify(input)))),
    ).toEqual(steps);
  });
  it("não liga canais manuais nem ativa a equipe ao usar o teste", () => {
    const t = build();
    expect(
      runJourney(t, { ...j, channel: "manual" }).map((s) => s.target),
    ).toEqual(["human", "", ""]);
    t.enabled = false;
    expect(runJourney(t, j)[0]?.target).toBe("human");
    expect(runJourney(t, { ...j, channel: "test" })[0]?.target).toBe("Lia");
    expect(t.enabled).toBe(false);
    expect(t.channels.test).toBeUndefined();
  });
  it("ignora empates fora do horário e detecta conflitos reais", () => {
    const t = build();
    t.rules[1] = {
      ...t.rules[1]!,
      priority: 1,
      keywords: "proposta",
      from: 11,
    };
    expect(runJourney(t, j)[1]?.warnings).toEqual([]);
    expect(runJourney(t, { ...j, hour: 11 })[1]?.warnings.join()).toContain(
      "Empate",
    );
    t.links.push({ ...t.links[0]!, id: "repeat", target: "Nina" });
    expect(runJourney(t, j)[1]?.warnings.join()).toContain("transferências");
  });
  it("indica uma regra genérica que bloqueia uma intenção na primeira mensagem", () => {
    const t = build();
    t.rules[0]!.priority = 4;
    t.links = [];
    expect(runJourney(t, { ...j, ...script(2) })[0]?.warnings).toEqual([]);
    expect(
      runJourney(t, { ...j, turns: [j.turns[1]!] })[0]?.warnings.join(),
    ).toContain("regra geral");
  });
  it("interrompe retornos circulares, contatos acima do limite e destinos indisponíveis", () => {
    const t = build();
    t.links.push({
      ...t.links[0]!,
      id: "return",
      source: "Caio",
      target: "Lia",
      keywords: "voltar",
    });
    const steps = runJourney(t, {
      ...j,
      turns: [...j.turns.slice(0, 2), { text: "Voltar", expected: "Lia" },
        { text: "Proposta", expected: "human" }],
    });
    expect(steps[2]?.target).toBe("Lia");
    expect(steps[3]?.reason).toContain("circular");
    t.agents[1]!.enabled = false;
    expect(runJourney(t, j)[1]?.warnings.join()).toContain("destino");
    t.agents[0]!.policy = { maxTurns: 1 };
    expect(
      runJourney(t, { ...j, turns: [j.turns[0]!, j.turns[0]!] })[1]?.reason,
    ).toContain("Limite");
  });
  it("recusa roteiro inválido, excessivo ou vazio", () => {
    for (const turns of [
      [],
      Array(13).fill(j.turns[0]),
      [{ text: "   ", expected: "" }],
    ])
      expect(journeySchema.safeParse({ ...j, turns }).success).toBe(false);
  });
});

describe("Jornadas com modelos no laboratório", () => {
  const task = {
    action: "task" as const,
    reply: "Teste",
    detail: "Revisar",
    summary: "",
  };
  it("leva o histórico da triagem ao comercial, mostra ações e encerra sem consultar outro modelo", async () => {
    const team = build();
    const before = structuredClone(team);
    const inputs: [string, string[]][] = [];
    const steps = await simulateJourney(
      team,
      j,
      async (_config, scene, history) => {
        inputs.push([scene.previous, history]);
        return {
          agent: scene.previous ? "Caio" : "Lia",
          reason: "Simulação",
          modelLabel: scene.previous ? "Comercial" : "Triagem",
          result: task,
          state: "pending",
        };
      },
      new AbortController().signal,
    );
    expect(inputs).toEqual([
      ["", []],
      ["Lia", ["Cliente · " + j.turns[0]!.text, "Lia · Teste"]],
    ]);
    expect(steps.map((s) => s.target)).toEqual(["Lia", "Caio", "human"]);
    expect(steps.map((s) => s.simulation?.modelLabel)).toEqual([
      "Triagem",
      "Comercial",
      undefined,
    ]);
    expect(steps[1]).toMatchObject({
      review: true,
      simulation: { result: task },
    });
    expect(team).toEqual(before);
  });
  it("respeita canal manual e transferência humana decidida pelo modelo", async () => {
    let calls = 0;
    const simulate = async () => {
      calls++;
      return {
        agent: "Lia",
        reason: "Modelo",
        result: { ...task, action: "human" as const },
      };
    };
    for (const channel of ["manual", "wa"]) {
      const steps = await simulateJourney(
        build(),
        { ...j, channel },
        simulate,
        new AbortController().signal,
      );
      expect(steps.map((s) => s.target)).toEqual(["human", "", ""]);
    }
    expect(calls).toBe(1);
  });
  it("permite classificação semântica quando não há regra geral", async () => {
    const team = build();
    team.rules = team.rules.filter((rule) => rule.keywords);
    const steps = await simulateJourney(
      team,
      { ...j, turns: [{ text: "Quais são os preços?", expected: "Caio" }] },
      async () => ({ agent: "Caio", reason: "Intenção", result: task }),
      new AbortController().signal,
    );
    expect(steps[0]?.passed).toBe(true);
  });
  it("interrompe ao cancelar ou ao falhar a inferência", async () => {
    const c = new AbortController();
    await expect(
      simulateJourney(
        build(),
        j,
        async () => ({ agent: "Lia", reason: "Erro", result: null }),
        c.signal,
      ),
    ).rejects.toThrow("passo 1");
    await expect(
      simulateJourney(
        build(),
        j,
        async () => {
          c.abort();
          return { agent: "Lia", reason: "Modelo", result: task };
        },
        c.signal,
      ),
    ).rejects.toMatchObject({ name: "AbortError" });
  });
  it("compara doze destinos e limita o contexto às dezesseis últimas falas", async () => {
    const scenario = {
      ...j,
      turns: Array.from({ length: 12 }, (_, i) => ({
        text: "Olá " + i,
        expected: "Lia",
      })),
    };
    let last: string[] = [];
    const steps = await simulateJourney(
      build(),
      scenario,
      async (_team, _scene, history) => {
        last = history;
        return { agent: "Lia", reason: "Modelo", result: task };
      },
      new AbortController().signal,
    );
    expect(steps).toHaveLength(12);
    expect(steps.every((s) => s.passed)).toBe(true);
    expect(last).toHaveLength(16);
    expect(last[0]).toBe("Cliente · Olá 3");
  });
});
