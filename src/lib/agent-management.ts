import type { Agent, Team } from "./agent-team";
import { graphErrors } from "./agent-graph";

export function copyAgent(team: Team, agent: Agent): Agent {
  const copy = structuredClone(agent);
  let i = 1;
  do {
    const suffix = i === 1 ? " (cópia)" : " (cópia " + i + ")";
    copy.name = agent.name.slice(0, 160 - suffix.length).trimEnd() + suffix;
    i++;
  } while (team.agents.some((a) => a.name === copy.name));
  copy.id = crypto.randomUUID();
  copy.enabled = false;
  if (copy.policy) {
    copy.policy.automatic = [];
    delete copy.policy.businessModules;
    delete copy.policy.businessActions;
  }
  return copy;
}

export function planRemoval(team: Team, id: string, to = "") {
  const agents = team.agents.filter((a) => a.id !== id);
  if (
    agents.length === team.agents.length ||
    (to && !agents.some((a) => a.id === to && a.enabled))
  )
    throw new Error("Selecione um agente disponível.");
  const rulesAffected = team.rules.filter(
    (r) =>
      r.agent === id ||
      r.graph?.nodes.some((n) => n.type === "target" && n.agent === id),
  );
  const linksAffected = team.links.filter(
    (l) => l.source === id || l.target === id,
  );
  const tests =
    team.critical?.filter(
      (c) => c.expected === id || c.scene.previous === id,
    ) ?? [];
  const replace = (key: string) => (key === id ? to || "human" : key);
  const rules = team.rules
    .filter((r) => to || r.agent !== id || r.graph)
    .map((r) => {
      if (!rulesAffected.includes(r)) return r;
      const next = { ...r, agent: replace(r.agent) };
      if (r.graph)
        next.graph = {
          ...r.graph,
          nodes: r.graph.nodes.map((n) => {
            if (n.type !== "target" || n.agent !== id) return n;
            return to
              ? { ...n, agent: to }
              : { type: "target" as const, id: n.id, agent: "human" };
          }),
        };
      return next;
    });
  const links = team.links
    .filter((l) => to || !linksAffected.includes(l))
    .map((l) => ({
      ...l,
      source: replace(l.source),
      target: replace(l.target),
    }))
    .filter((l) => l.source !== l.target);
  const next: Team = { ...team, agents, rules, links };
  if (team.groups)
    next.groups = team.groups
      .map((group) => ({
        ...group,
        agents: [
          ...new Set(
            group.agents.map((a) => (a === id ? to : a)).filter(Boolean),
          ),
        ],
        ruleIds: group.ruleIds.filter((key) => rules.some((r) => r.id === key)),
        linkIds: group.linkIds.filter((key) => links.some((l) => l.id === key)),
      }))
      .filter((group) => group.agents.length);
  if (team.critical)
    next.critical = team.critical
      .filter((c) => to || !tests.includes(c))
      .map((c) => ({
        ...c,
        expected: replace(c.expected),
        scene: { ...c.scene, previous: replace(c.scene.previous) },
      }));
  const errors = rules.flatMap((r) =>
    r.graph ? graphErrors(r.graph, agents) : [],
  );
  return { next, rulesAffected, linksAffected, tests, errors };
}
