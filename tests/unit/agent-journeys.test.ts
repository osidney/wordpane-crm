import { describe, it, expect } from "vitest";
import {
  runJourney,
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
    expect(
      runJourney(t, {
        ...j,
        turns: [...j.turns.slice(0, 2), { text: "Voltar", expected: "human" }],
      })[2]?.reason,
    ).toContain("circular");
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
