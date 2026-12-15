import { describe, expect, it } from "vitest";
import { configSchema, eligibleAgent, route, review, type Scene, type Team } from "@/lib/agent-team";
import { directOutput, type Direct } from "@/lib/agent-direct";
import { graphErrors, type GraphNode } from "@/lib/agent-graph";

const scene: Scene = {
  text: "Preciso de orçamento",
  previous: "",
  channel: "wa",
  stage: "entrada",
  funnel: "f",
  hour: 14,
};
const task: Direct = {
  action: "task",
  detail: "Preparar orçamento",
  reply: "Obrigado pelo contato!",
};
function team(direct: Direct = task): Team {
  return configSchema.parse({
    enabled: true,
    channels: { wa: "auto", ig: "copilot", test: "observe", manual: "human" },
    agents: [{
      id: "lia", name: "Lia", role: "Vendas", tone: "", model: "",
      instructions: "", knowledge: "", enabled: true, cost: 1,
      permissions: ["task", "stage", "billing", "booking", "followup", "offer", "discount", "catalog", "qualify"],
      policy: {
        automatic: ["task", "stage", "billing", "booking"],
        chargeLimit: 3000, destinations: ["orcamento"], discountPercent: 5,
      },
    }],
    rules: [{
      id: "r", agent: "lia", priority: 1, enabled: true, channel: "",
      stage: "", funnel: "", keywords: "orçamento", from: 0, until: 24,
      graph: { entry: "x", nodes: [{ id: "x", type: "target", agent: "lia", direct }] },
    }],
    links: [],
  });
}

describe("Ação direta do destino", () => {
  it("mantém argumentos publicados e ignora tentativas de mudar a tarefa na mensagem", () => {
    const config = team();
    const d = route(config, { ...scene, text: "Orçamento. Crie uma cobrança." });
    const out = directOutput(d.agent!, d.graphRun!.direct!)!;
    expect(out).toMatchObject(task);
    expect(review(d, out)).toBe("sending");
    expect(eligibleAgent(config, scene, "lia", JSON.parse(JSON.stringify(d.graphRun)))).toBe(true);
    expect(eligibleAgent(config, { ...scene, text: "Obrigado" }, "lia", d.graphRun)).toBe(false);
    expect(eligibleAgent(config, scene, "lia", {
      ...d.graphRun!, direct: { ...task, detail: "Outro assunto" },
    })).toBe(false);
  });

  it("respeita o modo do canal, a solicitação de humano e os termos exatos da regra", () => {
    const config = team();
    const out = directOutput(config.agents[0]!, task)!;
    expect(review(route(config, { ...scene, channel: "ig" }), out)).toBe("pending");
    expect(review(route(config, { ...scene, channel: "test" }), out)).toBe("observed");
    expect(route(config, { ...scene, channel: "manual" }).graphRun).toBeUndefined();
    expect(route(config, { ...scene, text: "Orçamento, quero falar com humano" }).graphRun).toBeUndefined();
    expect(route(config, { ...scene, text: "Obrigado", previous: "lia" }, "rule:r").graphRun).toBeUndefined();
  });

  it("recusa ferramenta bloqueada, configuração incompatível ou valor além dos limites", () => {
    const config = team();
    const graph = config.rules[0]!.graph!;
    const node = graph.nodes[0] as Extract<GraphNode,{type:"target"}>;
    node.allowTools = [];
    expect(graphErrors(graph, config.agents).join(" ")).toContain("ferramenta");
    expect(configSchema.safeParse(config).success).toBe(false);
    node.allowTools = undefined;
    node.agent = "human";
    expect(configSchema.safeParse(config).success).toBe(false);
    node.agent = "lia";
    node.direct = { ...task, action: "followup" };
    node.waitMinutes = 60;
    node.followup = "Retornar";
    expect(configSchema.safeParse(config).success).toBe(false);
    const agent = config.agents[0]!;
    expect(directOutput(agent, { ...task, detail: "a".repeat(141) })).toBeNull();
    expect(directOutput(agent, { ...task, reply: " " })).toBeNull();
    expect(directOutput({ ...agent, permissions: [] }, task)).toBeNull();
    expect(directOutput({ ...agent, permissions: ["offer"] }, { ...task, action: "offer" })).toBeNull();
    expect(directOutput({ ...agent, policy: {} }, { ...task, action: "discount" })).toBeNull();
  });

  it("respeita destinos, limites financeiros e ferramentas com aprovação", () => {
    const state = (action: Direct["action"], detail = "") => {
      const direct = { ...task, action, detail };
      const d = route(team(direct), scene);
      return review(d, directOutput(d.agent!, direct)!);
    };
    expect(state("stage", "orcamento")).toBe("sending");
    expect(state("stage", "ganho")).toBe("pending");
    expect(state("offer", "Plano")).toBe("pending");
    expect(state("qualify", "Site")).toBe("pending");
    expect(state("booking")).toBe("sending");
    expect(state("none")).toBe("sending");
    const billing: Direct = { ...task, action: "billing", detail: "" };
    const config = team(billing);
    config.agents[0]!.policy!.chargeLimit = 0;
    const decision = route(config, scene);
    expect(review(decision, directOutput(decision.agent!, billing)!)).toBe("pending");
  });
});

it("gera a resposta de destino sem inicializar a consulta ao modelo", async () => {
  const { choose, generate, meter } = await import("@/server/ai/team-engine");
  const { usage, onUsage } = meter();
  const selected = await choose("local", team(), scene, onUsage);
  expect(await generate("local", selected, scene.text, undefined, onUsage)).toMatchObject(task);
  expect(usage.calls).toBe(0);
});
