import { it, expect } from "vitest";
import {
  applyGroup,
  savePrivate,
  snapshot,
  duplicateGroup,
  omitGroup,
} from "@/lib/agent-groups";
import {
  configSchema,
  route,
  empty,
  type Agent,
  type GroupSnapshot,
} from "@/lib/agent-team";
import { planRemoval } from "@/lib/agent-management";

const agent = (id: string): Agent => ({
  id,
  name: id,
  enabled: true,
  permissions: ["history"],
  cost: 0,
  role: "Contato",
  knowledge: "",
  tone: "",
  instructions: "",
  model: "",
  policy: { businessModules: ["clinic"], automatic: ["task"] },
});
const group = (
  id: string,
  channel: string,
  agentId: string,
): GroupSnapshot => ({
  id,
  name: id,
  goal: "Meta",
  agents: [agent(agentId)],
  rules: [
    {
      id: id + "-1",
      agent: agentId,
      channel,
      funnel: "",
      stage: "",
      priority: 1,
      keywords: "",
      enabled: true,
      from: 0,
      until: 24,
    },
  ],
  links: [],
});
const base = {
  ...empty,
  enabled: true,
  channels: { wa: "auto" as const, ig: "auto" as const },
};
const scene = {
  channel: "wa",
  text: "preço",
  previous: "A",
  hour: 9,
  funnel: "",
  stage: "",
};
function sample() {
  const destination = group("Comercial", "wa", "B");
  destination.rules[0]!.priority = 10;
  const source = group("Suporte", "wa", "A");
  source.links.push({
    id: "L",
    source: "A",
    target: "B",
    targetGroup: destination.id,
    keywords: "preço",
    mode: "review",
    stage: "",
  });
  return applyGroup(
    applyGroup({ ...base, agents: [agent("B")] }, source),
    destination,
  );
}
it("respeita a equipe da regra ao compartilhar perfil entre canais", () => {
  const team = applyGroup(
    applyGroup(sample(), group("Social", "ig", "A")),
    group("Cobrança", "ig", "B"),
  );
  expect(team.agents).toHaveLength(2);
  expect(route(team, scene).link?.mode).toBe("review");
  expect(route(team, { ...scene, channel: "ig" }).agent?.id).toBe("A");
  expect(route(team, { ...scene, channel: "ig" }).link).toBeUndefined();
});
it("não abre destino se apenas regra de outra equipe estiver disponível", () => {
  const team = applyGroup(sample(), group("Cobrança", "wa", "B"));
  team.rules.find((r) => r.id === "Comercial-1")!.enabled = false;
  expect(route(team, scene).agent).toBeUndefined();
});
it("salva e reutiliza cópia no laboratório, sem autorizações automáticas ou referências externas", () => {
  const team = sample();
  const source = snapshot(team, team.groups![0]!);
  const saved = savePrivate(team, source);
  const draft = duplicateGroup(saved.library![0]!, team.agents);
  expect(draft.links).toEqual([]);
  expect(draft.rules[0]?.channel).toBe("test");
  expect(draft.rules[0]?.agent).toBe(draft.agents[0]?.id);
  expect(draft.agents[0]?.policy?.automatic).toEqual([]);
  expect(draft.agents[0]?.policy?.businessModules).toEqual([]);
  expect(draft.agents[0]?.id).not.toBe("A");
  expect(saved.library![0]!.agents[0]?.id).toBe("A");
  expect(applyGroup(saved, draft).groups).toHaveLength(3);
  expect(saved.channels).toEqual(base.channels);
});
it("edita apenas as regras do próprio grupo e mantém versões anteriores", () => {
  const team = sample();
  const source = snapshot(team, team.groups![0]!);
  source.rules[0]!.priority = 5;
  const updated = applyGroup(team, source);
  expect(updated.rules[0]?.priority).toBe(5);
  expect(team.rules[0]?.priority).toBe(1);
  expect(updated.rules[1]).toEqual(team.rules[1]);
  expect(updated.groups).toHaveLength(2);
});
it("remover equipe mantém perfis; remover integrante limpa referências e preserva biblioteca", () => {
  const team = sample();
  const removed = omitGroup(team, team.groups![1]!);
  expect(removed.agents).toEqual(team.agents);
  expect(removed.links).toEqual([]);
  const saved = savePrivate(team, snapshot(team, team.groups![1]!));
  const clean = planRemoval(saved, "B").next;
  expect(clean.groups).toHaveLength(1);
  expect(clean.library).toEqual(saved.library);
  expect(configSchema.safeParse(clean).success).toBe(true);
});

it("a palavra-chave de outra equipe não troca quem já está atendendo", () => {
  const team = sample();
  team.rules[1]!.keywords = "financeiro";
  const other = group("Cobrança", "wa", "C");
  other.rules[0]!.keywords = "financeiro";
  const all = applyGroup(team, other);
  expect(route(all, { ...scene, text: "financeiro" }).agent?.id).toBe("A");
  expect(
    route(all, { ...scene, text: "geral" }, "rule:Cobrança-1").agent?.id,
  ).toBe("A");
  expect(route(all, scene).agent?.id).toBe("B");
});
