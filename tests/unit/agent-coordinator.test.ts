import { it, expect, vi, beforeEach } from "vitest";
import { route, configSchema, type Team, type Scene } from "@/lib/agent-team";
import { coordinate } from "@/server/ai/coordinator";
const ai = vi.hoisted(() => vi.fn());
vi.mock("@/lib/ai", () => ({ chatJson: ai }));
const db = vi.hoisted(() =>
  vi.fn<() => unknown>(() => {
    throw Error("simulação consultou dados reais");
  }),
);
vi.mock("@/lib/db", () => ({ getSql: db }));
const build = (): Team =>
  configSchema.parse({
    enabled: true,
    channels: { wa: "auto", ig: "copilot", test: "observe", other: "human" },
    agents: ["A", "B"].map((id) => ({
      id,
      name: id,
      role: "Suporte",
      instructions: "",
      knowledge: "",
      model: "",
      tone: "",
      cost: 0,
      enabled: true,
      permissions: ["history"],
    })),
    rules: ["A", "B"].map((agent, i) => ({
      id: agent,
      agent,
      priority: i + 1,
      channel: "",
      funnel: "f",
      stage: "novo",
      keywords: i ? "preço" : "",
      enabled: true,
      from: 9,
      until: 18,
    })),
    links: [
      {
        id: "L",
        source: "A",
        target: "B",
        mode: "review",
        keywords: "proposta, desconto",
        stage: "",
      },
    ],
  });
const scene: Scene = {
  channel: "wa",
  funnel: "f",
  stage: "novo",
  hour: 9,
  text: "Olá",
  previous: "",
};

let team: Team;
beforeEach(() => {
  team = build();
  team.coordinator = { enabled: true, threshold: 80, history: 2 };
  team.agents[1]!.role = "Vendas";
  ai.mockReset();
});
function decide(overrides: Partial<Scene> = {}) {
  const input = { ...scene, ...overrides };
  return coordinate(
    "org",
    team,
    input,
    route(team, input),
    undefined,
    "lab",
    undefined,
    ["antiga", "site", "fora"],
  );
}
function reply(id: string, confidence = 90, intent = "Vendas") {
  ai.mockResolvedValue({ ok: true, data: { id, confidence, intent } });
}
it("escolhe especialista em regra geral e respeita o limite de histórico", async () => {
  team.links = [];
  team.rules[1]!.keywords = "";
  reply("rule:B");
  const d = await decide({ text: "Quero contratar hospedagem" });
  expect(d.agent?.id).toBe("B");
  expect(d.reason).toContain("90%");
  expect(JSON.parse(ai.mock.calls[0]![1][1].content).historico).toEqual([
    "site",
    "fora",
  ]);
});
it("preserva aprovação e omite contexto sem autorização", async () => {
  team.agents[1]!.permissions = [];
  reply("link:L");
  expect((await decide({ previous: "A" })).link?.mode).toBe("review");
  expect(JSON.parse(ai.mock.calls[0]![1][1].content).historico).toEqual([]);
  reply("rule:B");
  expect((await decide()).agent).toBeUndefined();
});
it("mantém suporte e reconhece intenção de prospecção", async () => {
  reply("stay", 87, "Suporte");
  expect((await decide({ text: "site caiu" })).agent?.id).toBe("A");
  reply("link:L", 93, "Prospecção");
  expect((await decide({ text: "recebi seu convite" })).reason).toContain(
    "Prospecção",
  );
});
it("preserva canal humano, pedido explícito e regra específica", async () => {
  expect((await decide({ channel: "other" })).agent).toBeUndefined();
  expect((await decide({ text: "Quero um atendente" })).requestedHuman).toBe(
    true,
  );
  team.rules[1]!.priority = 1;
  team.rules.reverse();
  expect((await decide({ text: "preço" })).agent?.id).toBe("B");
  expect(ai).not.toHaveBeenCalled();
});
it("suspende por dúvida, indisponibilidade ou destino fora de escopo", async () => {
  reply("stay", 79);
  expect((await decide()).agent).toBeUndefined();
  ai.mockResolvedValue({ ok: false });
  expect((await decide()).agent).toBeUndefined();
  team.rules[1]!.channel = "ig";
  reply("link:L");
  expect((await decide()).agent).toBeUndefined();
});
it.each([
  "Olá",
  "Ainda não temos uma rotina para acompanhar os pedidos",
  "Gostaria de marcar uma reunião com alguém da equipe",
  "Não quero falar com um atendente",
])("a classificação sozinha não confirma pedido humano em %s", async text => {
  for (const [id, confidence, intent] of [
    ["human", 90, "Vendas"],
    ["human", 98, "Atendimento humano"],
    ["stay", 21, "Atendimento humano"],
  ] as const) {
    reply(id, confidence, intent);
    const d = await decide({ text, previous: "A" });
    expect(d.agent?.id).toBe("A");
    expect(d.requestedHuman).not.toBe(true);
  }
});

it("classifica áudio com histórico cronológico e contexto do funil", async () => {
  const query = Object.assign(
    vi
      .fn()
      .mockResolvedValueOnce([
        { message: "mais recente" },
        { message: "anterior" },
      ])
      .mockResolvedValueOnce([{ funil: "Comercial", etapa: "Entrada" }]),
    { array: (ids: string[]) => ids },
  );
  db.mockReturnValueOnce(query);
  reply("stay", 86, "Suporte");
  const input = { ...scene, text: "Meu site está fora do ar" };
  const result = await coordinate(
    "org",
    team,
    input,
    route(team, input),
    undefined,
    "turn:1",
    { conversation: "c", ids: ["m"], audio: true },
  );
  expect(result.reason).toContain("áudio transcrito");
  expect(JSON.parse(ai.mock.calls[0]![1][1].content)).toMatchObject({
    historico: [{ message: "anterior" }, { message: "mais recente" }],
    audio: true,
    mensagem: input.text,
    funil: "Comercial",
    etapa: "Entrada",
  });
  expect(query.mock.calls[0]!.slice(1)).toEqual([
    "org",
    "c",
    "org",
    "c",
    ["m"],
    2,
  ]);
});
