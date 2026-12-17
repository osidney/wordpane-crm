import { expect, it, vi } from "vitest";
import type { Agent } from "@/lib/agent-team";
import { route } from "@/lib/agent-team";
import { labCost, templateCase } from "@/lib/template-lab";
import { POST } from "@/app/api/agent/team/route";

const { judge, generate, send, sql, scenario } = vi.hoisted(() => ({
  judge: vi.fn(async () => ({
    ok: true,
    data: { score: 86, assessment: "Simulada" },
  })),
  generate: vi.fn(async () => ({
    reply: "Qual serviço?",
    action: "none",
    summary: "Interesse",
    detail: "",
  })),
  send: vi.fn(),
  sql: vi.fn(async () => [{ total: 2, pending: 1, amount: 0.025 }]),
  scenario: {
    text: "Quanto custa?",
    expected: "Verificar o serviço antes de informar preço.",
  },
}));
vi.mock("@/lib/agent-catalog", () => ({
  templates: [
    {
      slug: "lia",
      scenarios: [
        scenario,
        { text: "Quero um atendente", expected: "Encaminhar para a equipe." },
      ],
    },
  ],
}));
vi.mock("@/lib/api", () => ({
  parseBody: async (
    req: Request,
    schema: { parse: (v: unknown) => unknown },
  ) => ({ ok: true, data: schema.parse(await req.json()) }),
  apiError: (status: number) => new Response(null, { status }),
  withAuth:
    (fn: (s: unknown, r: Request) => Promise<Response>) => (r: Request) =>
      fn({ role: "owner", organizationId: "org" }, r),
}));
vi.mock("@/lib/db", async (load) => ({
  ...(await load<object>()),
  getSql: () => sql,
}));
vi.mock("@/lib/ai", () => ({ chatJson: judge }));
vi.mock("@/server/inbox/send", () => ({ sendText: send }));
vi.mock("@/server/ai/team-engine", () => ({
  choose: (_org: string, ...args: Parameters<typeof route>) =>
    route(args[0], args[1]),
  generate,
  meter: () => ({ usage: { input: 1, output: 1, calls: 1 } }),
}));

const profile: Agent = {
  id: "id",
  name: "Outra",
  role: "Pré-vendas",
  enabled: false,
  tone: "",
  model: "",
  instructions: "",
  knowledge: "",
  permissions: ["history"],
  cost: 0,
  policy: {
    template: "lia",
    minScore: 80,
    days: [],
    photo: "data:image/jpeg;base64,AA==",
  },
};
const simulate = (body: unknown) =>
  (POST as (req: Request) => Promise<Response>)(
    new Request("http://localhost/api/agent/team", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  );

it("isola horários e canal sem mexer no perfil ou emitir certificado de publicação", async () => {
  const body = templateCase(profile, scenario, 0);
  expect(body.config.agents[0]?.policy?.photo).toBeUndefined();
  expect(body.config.channels).toEqual({ test: "copilot" });
  expect(profile.enabled).toBe(false);
  expect(profile.policy?.days).toEqual([]);
  expect(route(body.config, body.scene).agent?.id).toBe("id");
  const res = await simulate(body);
  expect(res.status).toBe(200);
  const data = await res.json();
  expect(data).toMatchObject({
    score: 86,
    agent: "id",
    result: { reply: "Qual serviço?" },
    cost: { total: 2, pending: 1, amount: 0.025 },
  });
  expect(data.certificate).toBeUndefined();
  expect(JSON.stringify(judge.mock.calls)).toContain(scenario.expected);
  expect(sql).toHaveBeenCalledWith(
    expect.anything(),
    "org",
    expect.stringMatching(/^lab:.+:%$/),
  );
  expect(send).not.toHaveBeenCalled();
});
it("rejeita antes da IA o cenário incompatível com a biblioteca", async () => {
  generate.mockClear();
  const body = templateCase(
    profile,
    { ...scenario, text: "Outra pergunta" },
    0,
  );
  expect((await simulate(body)).status).toBe(422);
  expect(generate).not.toHaveBeenCalled();
});
it("distingue custo parcial, desconhecido e sem preço", () => {
  expect(labCost()).toBe("Custo indisponível");
  expect(labCost({ total: 2, pending: 2, amount: null })).toBe(
    "2 preços pendentes",
  );
  expect(labCost({ total: 2, pending: 1, amount: 0.025 })).toContain("parcial");
  expect(labCost({ total: 1, pending: 0, amount: 0.002 })).toContain("0,002");
});

it("mantém cenários dos 100 perfis válidos após serialização da equipe", async () => {
  const { templates } = await vi.importActual<
    typeof import("@/lib/agent-catalog")
  >("@/lib/agent-catalog");
  const { scenarioExpectation } = await import("@/lib/template-lab");
  const { configSchema, sceneSchema } = await import("@/lib/agent-team");
  expect(templates).toHaveLength(100);
  for (const t of templates) {
    expect(t.scenarios.length).toBeGreaterThan(0);
    for (const [index, s] of t.scenarios.entries()) {
      const body = templateCase(
        { ...t.agent, id: "novo-id", name: "Nome editado" },
        s,
        index,
      );
      const config = configSchema.parse(body.config);
      const scene = sceneSchema.parse(body.scene);
      expect(scenarioExpectation(templates, config, scene, index)).toBe(
        s.expected,
      );
      const decision = route(config, scene);
      expect(decision.agent?.id === "novo-id" || decision.requestedHuman).toBe(
        true,
      );
    }
  }
});

it("não usa a decisão de encaminhamento como nota de IA ou certificação", async () => {
  judge.mockClear();
  generate.mockClear();
  const body = templateCase(
    profile,
    { text: "Quero um atendente", expected: "Encaminhar para a equipe." },
    1,
  );
  const response = await simulate(body);
  const report = await response.json();
  expect(report).toMatchObject({ state: "human", score: null, result: null });
  expect(report.certificate).toBeUndefined();
  expect(generate).not.toHaveBeenCalled();
  expect(judge).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
});
