import { replayPath } from "@/lib/agent-path";
import { describe, expect, it } from "vitest";
import {
  configSchema,
  eligibleAgent,
  route,
  type Team,
  type Scene,
} from "@/lib/agent-team";
import {
  graphErrors,
  walkGraph,
  type Graph,
  type GraphNode,
} from "@/lib/agent-graph";

function graph(): Graph {
  return {
    entry: "priority",
    nodes: [
      {
        id: "priority",
        type: "condition",
        field: "leadPriority",
        value: "alta",
        yes: "staff",
        no: "topic",
      },
      {
        id: "topic",
        type: "condition",
        field: "keywords",
        value: "preço, orçamento",
        yes: "sales",
        no: "triage",
      },
      { id: "staff", type: "target", agent: "human" },
      {
        id: "sales",
        type: "target",
        agent: "B",
        waitMinutes: 1440,
        followup: "Ainda precisa de ajuda?",
      },
      { id: "triage", type: "target", agent: "A" },
    ],
  };
}
function build(g: Graph | undefined = graph()): Team {
  return configSchema.parse({
    enabled: true,
    channels: { wa: "auto", ig: "copilot", manual: "human", test: "observe" },
    agents: ["A", "B"].map((id) => ({
      id,
      name: id,
      role: "Atendimento",
      enabled: true,
      model: "",
      tone: "",
      instructions: "",
      knowledge: "",
      cost: 0,
      permissions: ["followup"],
    })),
    rules: [
      {
        id: "R",
        agent: "A",
        channel: "",
        funnel: "f",
        stage: "novo",
        keywords: "",
        from: 0,
        until: 24,
        priority: 1,
        enabled: true,
        graph: g,
      },
    ],
    links: [
      {
        id: "human",
        source: "A",
        target: "human",
        mode: "review",
        keywords: "atendente",
        stage: "",
        members: ["pessoa"],
      },
    ],
  });
}
const scene: Scene = {
  channel: "wa",
  funnel: "f",
  stage: "novo",
  hour: 9,
  date: "2026-12-14",
  text: "Qual o preco?",
  previous: "",
};
describe("Fluxos com ramificações", () => {
  it("roteia pela mesma versão após serialização e registra o caminho completo", () => {
    const team = build(),
      d = route(configSchema.parse(JSON.parse(JSON.stringify(team))), scene);
    expect(d.agent?.id).toBe("B");
    expect(d.graphRun).toMatchObject({
      ruleId: "R",
      path: ["priority", "topic", "sales"],
      agent: "B",
      waitMinutes: 1440,
      followup: "Ainda precisa de ajuda?",
    });
    expect(eligibleAgent(team, scene, "B", d.graphRun)).toBe(true);
    expect(
      eligibleAgent(team, { ...scene, text: "preços" }, "B", d.graphRun),
    ).toBe(false);
    expect(
      eligibleAgent(team, { ...scene, leadPriority: "alta" }, "B", d.graphRun),
    ).toBe(false);
    expect(
      eligibleAgent(team, scene, "B", { ...d.graphRun!, ruleId: "x" }),
    ).toBe(false);
  });
  it("respeita a rota humana mesmo com atendimento anterior", () => {
    const d = route(build(), { ...scene, leadPriority: "alta", previous: "A" });
    expect(d.agent).toBeUndefined();
    expect(d.graphRun?.path).toEqual(["priority", "staff"]);
    expect(d.graphRun?.waitMinutes).toBeUndefined();
  });
  it("preserva pedidos humanos e o vínculo explícito", () => {
    const d = route(build(), { ...scene, text: "Quero um atendente" });
    expect(d.agent).toBeUndefined();
    expect(d.link?.members).toEqual(["pessoa"]);
    expect(d.graphRun).toBeUndefined();
  });
  it.each([
    { channel: "manual" },
    { channel: "desconhecido" },
    { stage: "perdido" },
    { funnel: "outro" },
  ])("não sai do escopo %j", (patch) => {
    const team = build(),
      input = { ...scene, ...patch };
    expect(route(team, input).agent).toBeUndefined();
    expect(eligibleAgent(team, input, "B", route(team, scene).graphRun)).toBe(
      false,
    );
  });
  it("impede que uma ramificação contorne as restrições do destino", () => {
    const team = build();
    team.rules.push({
      ...team.rules[0]!,
      id: "second",
      agent: "B",
      graph: undefined,
      priority: 2,
      channel: "ig",
    });
    expect(route(team, scene).agent).toBeUndefined();
    expect(route(team, { ...scene, channel: "ig" }).agent?.id).toBe("B");
    team.agents[1]!.policy = { exceptions: [scene.date!] };
    expect(route(team, { ...scene, channel: "ig" }).agent).toBeUndefined();
    team.agents[1]!.enabled = false;
    expect(
      route(team, { ...scene, channel: "ig", date: "2026-12-15" }).agent,
    ).toBeUndefined();
  });
  it("continua compatível com a regra sem grafo", () => {
    const team = build();
    delete team.rules[0]!.graph;
    const d = route(configSchema.parse(team), scene);
    expect(d.agent?.id).toBe("A");
    expect(d.graphRun).toBeUndefined();
  });
  it.each([
    ["channel", "wa"],
    ["hour", "22-10"],
    ["hour", "9"],
    ["city", "sao paulo"],
    ["funnel", "f"],
    ["stage", "novo"],
    ["keywords", "orçamento,PREÇO"],
  ] as const)("aceita condição %s %s", (field, value) => {
    const g = graph();
    g.nodes[1] = {
      id: "topic",
      type: "condition",
      field,
      value,
      yes: "sales",
      no: "triage",
    };
    expect(walkGraph(g, { ...scene, city: "São Paulo" }).agent).toBe("B");
  });
  it("o fim do turno é exclusivo", () => {
    const g = graph();
    g.nodes[1] = {
      id: "topic",
      type: "condition",
      field: "hour",
      value: "21-9",
      yes: "sales",
      no: "triage",
    };
    expect(walkGraph(g, scene).agent).toBe("A");
  });
  const invalid: Array<[string, (g: Graph) => void]> = [
    ["ciclo", (g) => Object.assign(g.nodes[1]!, { no: g.entry })],
    [
      "entrada",
      (g) => {
        g.entry = "inexistente";
      },
    ],
    ["saída", (g) => Object.assign(g.nodes[0]!, { yes: "inexistente" })],
    ["saída duplicada", (g) => Object.assign(g.nodes[1]!, { yes: "triage" })],
    ["destino", (g) => Object.assign(g.nodes[3]!, { agent: "inexistente" })],
    [
      "hora",
      (g) => Object.assign(g.nodes[1]!, { field: "hour", value: "24-9" }),
    ],
    [
      "bloco desconectado",
      (g) => g.nodes.push({ id: "extra", type: "target", agent: "human" }),
    ],
    ["id repetido", (g) => g.nodes.push(g.nodes[0]!)],
    ["espera em humano", (g) => Object.assign(g.nodes[3]!, { agent: "human" })],
    [
      "espera sem retorno",
      (g) => Object.assign(g.nodes[3]!, { followup: undefined }),
    ],
    ["prazo longo", (g) => Object.assign(g.nodes[3]!, { waitMinutes: 43201 })],
    [
      "retorno longo",
      (g) => Object.assign(g.nodes[3]!, { followup: "x".repeat(501) }),
    ],
    [
      "mais de vinte blocos",
      (g) => {
        for (let i = 0; i < 16; i++)
          g.nodes.push({
            id: String(i),
            type: "target",
            agent: "human",
          } satisfies GraphNode);
      },
    ],
  ];
  it.each(invalid)("recusa %s no editor e no servidor", (label, change) => {
    const team = build(),
      g = team.rules[0]!.graph!;
    change(g);
    expect(graphErrors(g, team.agents).length).toBeGreaterThan(0);
    expect(configSchema.safeParse(team).success).toBe(false);
  });
  it("não agenda para perfil sem permissão", () => {
    const team = build();
    team.agents[1]!.permissions = [];
    expect(configSchema.safeParse(team).success).toBe(false);
  });
  it("rascunho circular termina em humano", () => {
    const g = graph();
    Object.assign(g.nodes[1]!, { yes: "priority" });
    expect(walkGraph(g, scene).agent).toBe("human");
  });
});
describe("Ações por destino", () => {
  it("intersecta permissões sem elevar privilégios ou alterar o perfil", () => {
    const team = build();
    const agent = team.agents[1]!;
    agent.permissions = [
      "history",
      "ficha",
      "catalog",
      "followup",
      "task",
      "voice",
    ];
    Object.assign(team.rules[0]!.graph!.nodes[3]!, {
      allowTools: ["followup", "billing"],
    });
    const d = route(configSchema.parse(team), scene);
    expect(d.agent?.permissions).toEqual([
      "history",
      "ficha",
      "catalog",
      "followup",
    ]);
    expect(d.graphRun?.allowTools).toEqual(["followup", "billing"]);
    expect(d.graphRun?.waitMinutes).toBe(1440);
    expect(agent.permissions).toContain("voice");
    expect(
      eligibleAgent(team, scene, "B", {
        ...d.graphRun!,
        allowTools: undefined,
      }),
    ).toBe(false);
  });
  it("lista vazia bloqueia todas as ações, preservando acesso de leitura", () => {
    const team = build();
    team.agents[0]!.permissions = [
      "history",
      "voice",
      "offer",
      "stage",
      "qualify",
    ];
    Object.assign(team.rules[0]!.graph!.nodes[4]!, { allowTools: [] });
    expect(route(team, { ...scene, text: "Oi" }).agent?.permissions).toEqual([
      "history",
    ]);
  });
  it.each([
    ["task"],
    ["followup", "unknown"],
    ["followup", "history"],
    ["followup", "followup"],
  ])("rejeita ação inválida ou espera sem permissão %s", (...allowTools) => {
    const team = build();
    Object.assign(team.rules[0]!.graph!.nodes[3]!, { allowTools });
    expect(configSchema.safeParse(team).success).toBe(false);
  });
});

it("mede cada decisão e reavalia somente o trecho escolhido sem alterar a trilha original", () => {
  const team = build();
  const run = route(team, scene).graphRun!;
  const snapshot = structuredClone(run);
  expect(run.trace).toHaveLength(3);
  expect(run.trace?.every((t) => Number.isFinite(t.ms) && t.ms >= 0)).toBe(
    true,
  );
  expect(
    replayPath(team, run, 1, { ...scene, text: "Olá", leadPriority: "alta" }),
  ).toMatchObject({
    changed: true,
    steps: ["Mensagem contém · preço, orçamento → Não", "A"],
  });
  expect(replayPath(team, run, 3, scene)).toBeNull();
  expect(run).toEqual(snapshot);
});

it("localiza a condição inválida, a saída ausente e o ciclo sem expor o texto da conversa", () => {
  const input = graph();
  const head = input.nodes[0]!;
  if (head.type !== "condition") throw Error();
  head.no = head.id;
  expect(walkGraph(input, scene).trace?.[0]?.failure).toMatch(/Ciclo/);
  head.no = "inexistente";
  expect(walkGraph(input, scene).trace?.[0]?.failure).toMatch(/Saída/);
  head.value = "inaceitável";
  expect(walkGraph(input, scene).trace?.[0]?.failure).toMatch(/inválida/);
});
