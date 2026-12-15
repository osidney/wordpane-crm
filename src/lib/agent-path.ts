import type { GraphRun } from "./agent-graph";
import type { Team, Directory } from "./agent-team";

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
