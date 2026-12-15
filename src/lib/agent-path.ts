import { walkGraph, type GraphRun } from "./agent-graph";
import type { Team, Directory, Scene } from "./agent-team";

const fields = {
  channel: "Conexão",
  city: "Cidade",
  leadPriority: "Prioridade",
  funnel: "Funil",
  stage: "Etapa",
  keywords: "Mensagem contém",
  hour: "Hora",
};
export function describePath(team: Team, run?: GraphRun, options?: Directory) {
  if (!run) return [];
  const rule = team.rules.find((r) => r.id === run.ruleId);
  const graph = rule?.graph;
  if (!graph) return [];
  return run.path.map((id, i) => {
    const node = graph.nodes.find((n) => n.id === id);
    if (!node) return "Bloco indisponível";
    if (node.type === "target")
      return node.agent === "human"
        ? "Equipe humana"
        : (team.agents.find((a) => a.id === node.agent)?.name ?? "Agente");
    if (!run.path[i + 1]) return fields[node.field] + " · " + node.value;
    const lists = {
      funnel: options?.funnels,
      stage: options?.stages,
      channel: options?.channels,
    };
    const label =
      node.field === "leadPriority"
        ? { alta: "Alta", media: "Média", baja: "Baixa" }[node.value]
        : node.field === "channel" ||
            node.field === "stage" ||
            node.field === "funnel"
          ? lists[node.field]?.find((a) => a.id === node.value)?.name
          : undefined;
    return (
      fields[node.field] +
      " · " +
      (label ?? node.value) +
      " → " +
      (node.yes === run.path[i + 1] ? "Sim" : "Não")
    );
  });
}

// Replay is a pure evaluation of a visited suffix. Never enter the live engine.
export function replayPath(
  team: Team,
  original: GraphRun,
  index: number,
  scene: Scene,
) {
  const graph = team.rules.find((rule) => rule.id === original.ruleId)?.graph;
  const entry = original.path[index];
  if (!graph || !entry || !graph.nodes.some((n) => n.id === entry)) return null;
  const next = walkGraph({ ...graph, entry }, scene);
  return {
    steps: describePath(team, { ...next, ruleId: original.ruleId }),
    trace: next.trace,
    changed:
      next.path.length !== original.path.length - index ||
      next.path.some((key, i) => key !== original.path[index + i]),
  };
}
