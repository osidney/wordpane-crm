import { describe, it, expect } from "vitest";
import {
  blueprintSchema,
  buildBlueprint,
  groupScope,
  simulatePath,
  groupTotals,
} from "@/lib/team-intelligence";
import { empty, configSchema } from "@/lib/agent-team";
const plan = {
  name: "Agenda de visitas",
  goal: "Organizar visitas.",
  examples: ["olá", "visita", "quero um atendente"],
  specialists: [
    { slug: "clara", keywords: "visita,marcar", reason: "Agendar visitas." },
  ],
};
const options = { channels: [], stages: [], funnels: [] };
const scene = { channel: "test", funnel: "", stage: "", hour: 10 };
describe("Equipe por descrição", () => {
  it("não aceita permissões nem operações ou perfis fora do catálogo", () => {
    expect(blueprintSchema.safeParse({ ...plan, enabled: true }).success).toBe(
      false,
    );
    for (const item of [
      { slug: "x" },
      { permissions: ["billing"] },
      { keywords: " , " },
    ])
      expect(
        blueprintSchema.safeParse({
          ...plan,
          specialists: [{ ...plan.specialists[0], ...item }],
        }).success,
      ).toBe(false);
    expect(
      blueprintSchema.safeParse({
        ...plan,
        specialists: [...plan.specialists, ...plan.specialists],
      }).success,
    ).toBe(false);
  });
  it("isola o laboratório e usa o motor real com coordenador, revisão e humano", () => {
    const team = { ...empty, channels: { wa: "human" as const } };
    const { draft, group } = buildBlueprint(team, options, plan);
    expect(configSchema.parse(draft).groups).toEqual([group]);
    expect(draft.enabled).toBe(false);
    expect(draft.channels).toEqual(team.channels);
    expect(draft.rules.every((r) => r.channel === "test")).toBe(true);
    expect(draft.links.every((l) => l.mode === "review")).toBe(true);
    expect(draft.agents.every((a) => !a.policy?.automatic?.length)).toBe(true);
    expect(team.agents).toHaveLength(0);
    expect(
      simulatePath(draft, scene, plan.examples)[0]?.decision.agent,
    ).toBeUndefined();
    const path = simulatePath(groupScope(draft, group), scene, [
      ...plan.examples,
      "olá",
    ]);
    expect(path.map((step) => step.decision.agent?.policy?.template)).toEqual([
      "atlas",
      "clara",
      undefined,
    ]);
    expect(path[1]?.decision.link?.mode).toEqual("review");
    expect(path[2]?.decision.requestedHuman).toBe(true);
    expect(() => buildBlueprint(draft, options, plan)).toThrow("Já existe");
  });
  it("interrompe alternância circular", () => {
    const { draft, group } = buildBlueprint(empty, options, plan);
    const path = simulatePath(groupScope(draft, group), scene, [
      "olá",
      "visita",
      "setor correto",
      "visita",
      "outro assunto",
    ]);
    expect(path.at(-1)?.loop).toBe(true);
    expect(path).toHaveLength(4);
  });
  it("contabiliza apenas integrantes, mantendo preços pendentes", () => {
    const { group } = buildBlueprint(empty, options, plan);
    const m = {
      agent: group.agents[0]!,
      threads: 2,
      sent: 1,
      failed: 1,
      pending: 0,
      qualified: 0,
      booked: 0,
      won: 2,
      cost: "1.2",
      unpriced: 3,
      closed: 0,
      human: 1,
      seconds: null,
      satisfaction: null,
    };
    expect(
      groupTotals(group, [m], [group, { ...group, id: "other" }]).sent,
    ).toBe(0);
    expect(
      groupTotals(group, [m, { ...m, agent: "outro" }], [group]),
    ).toMatchObject({
      sent: 1,
      won: 2,
      cost: 1.2,
      unpriced: 3,
    });
  });
});
