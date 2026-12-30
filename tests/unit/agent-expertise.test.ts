import { vi, it, expect } from "vitest";
import { templates } from "@/lib/agent-catalog";
import { agentSchema, configSchema } from "@/lib/agent-team";
import {
  commercialTurns,
  specialtyKeys,
  specialtyPrompt,
  profileScenarios,
} from "@/lib/agent-expertise";
import { templateCase, scenarioExpectation } from "@/lib/template-lab";
import { simulateJourney } from "@/lib/agent-journeys";
import { turnAutonomy } from "@/server/ai/turn-autonomy";
const { reserve, finish } = vi.hoisted(() => ({
  reserve: vi.fn(),
  finish: vi.fn(),
}));
vi.mock("@/server/autonomy/gate", () => ({
  reserveAutonomy: reserve,
  finishAutonomy: finish,
}));

it.each(specialtyKeys)(
  "método %s em perfil próprio preserva permissões e avalia só o cenário correspondente",
  (key) => {
    const agent = agentSchema.parse({
      ...templates[0]!.agent,
      policy: { specialty: key },
      permissions: [],
    });
    expect(specialtyPrompt(agent)).toContain(
      "Não use esta metodologia para ampliar permissões",
    );
    const scenarios = profileScenarios(agent);
    expect(scenarios).toHaveLength(2);
    scenarios.forEach((s, i) => {
      const { config, scene } = templateCase(agent, s, i);
      expect(config.agents[0]?.permissions).toEqual([]);
      expect(scenarioExpectation(templates, config, scene, i)).toBe(s.expected);
      expect(
        scenarioExpectation(
          templates,
          config,
          { ...scene, text: "Outro pedido" },
          i,
        ),
      ).toBeUndefined();
    });
  },
);

it("propõe especialistas ativos e não presume autorização para agendar", () => {
  const profiles = [
    "SDR e qualificação comercial",
    "Vendas consultivas e propostas",
    "Agendamentos de demonstrações",
  ].map((role) => templates.find((t) => t.agent.role === role)!.agent);
  const [sdr, closer, agenda] = profiles;
  expect(commercialTurns(profiles).map((t) => t.expected)).toEqual([
    sdr!.id,
    sdr!.id,
    closer!.id,
    agenda!.id,
    "human",
  ]);
  expect(
    commercialTurns(profiles.map((a) => ({ ...a, enabled: false }))).map(
      (t) => t.expected,
    ),
  ).toEqual(["", "", "", "", "human"]);
});

it.each(["sending", "pending"])(
  "jornada mantém avanço autorizado só em execução simulada (%s)",
  async (state) => {
    const a = {
      ...templates[0]!.agent,
      permissions: ["stage"],
      policy: { automatic: ["stage"], destinations: ["qualified"] },
    };
    const team = configSchema.parse({
      enabled: true,
      channels: { wa: "auto" },
      links: [],
      agents: [a],
      rules: [
        {
          id: "1",
          agent: a.id,
          channel: "wa",
          stage: "",
          funnel: "",
          from: 0,
          until: 24,
          keywords: "",
          priority: 1,
          enabled: true,
        },
      ],
    });
    const scenario = {
      persona: "Teste",
      date: "2026-12-14",
      stage: "new",
      funnel: "test",
      channel: "wa",
      hour: 10,
      turns: commercialTurns(team.agents).slice(0, 2),
    };
    const stages: string[] = [];
    await simulateJourney(
      team,
      scenario,
      async (_, scene) => {
        stages.push(scene.stage);
        return {
          reason: "teste",
          state,
          agent: a.id,
          result: {
            reply: "ok",
            summary: "ok",
            action: "stage",
            detail: "qualified",
          },
        };
      },
      new AbortController().signal,
    );
    expect(stages).toEqual(["new", state === "sending" ? "qualified" : "new"]);
    expect(scenario.stage).toBe("new");
  },
);

it("reserva o plano antes de executar e interrompe ao negar uma ferramenta", async () => {
  const guard = turnAutonomy("org", "conta", "turno");
  reserve
    .mockResolvedValueOnce({ allowed: true, ticket: "ticket" })
    .mockResolvedValueOnce({
      allowed: false,
      reason: "Pausado",
      status: "blocked",
    });
  expect(await guard.reserve("Lia", ["reply", "qualify", "stage"])).toEqual({
    reason: "Pausado",
    status: "blocked",
  });
  expect(reserve).toHaveBeenCalledTimes(2);
  expect(reserve).toHaveBeenLastCalledWith({
    org: "org",
    agent: "Lia",
    channel: "conta",
    area: "service",
    reference: "turno-1",
    action: "qualify",
  });
  await guard.finish("review");
  expect(finish).toHaveBeenCalledWith("ticket", "review");
});

it("registra separadamente a resposta enviada, a qualificação e a etapa recusada", async () => {
  const guard = turnAutonomy("org", "conta", "turno");
  for (const ticket of ["resposta", "ficha", "etapa"]) {
    reserve.mockResolvedValueOnce({ allowed: true, ticket });
  }
  expect(await guard.reserve("Lia", ["reply", "qualify", "stage"])).toBeNull();
  await guard.finish("done", {stage: "failed"});
  expect(finish).toHaveBeenCalledWith("resposta", "done");
  expect(finish).toHaveBeenCalledWith("ficha", "done");
  expect(finish).toHaveBeenCalledWith("etapa", "failed");
});
