import { verticalCatalog, isVerticalId, type VerticalId } from "./verticals";
import type { BusinessConversationGroup } from "./business-conversation";
import type { Decision } from "./agent-team";

export function selectedBusinesses(d: Decision): VerticalId[] {
  if (
    !d.agent ||
    d.mode === "human" ||
    d.mode === "observe" ||
    d.graphRun?.direct
  )
    return [];
  return [...new Set(d.agent.policy?.businessModules ?? [])].filter(
    (m) =>
      isVerticalId(m) &&
      (d.mode === "copilot" || !["legal", "clinic", "aesthetics"].includes(m)),
  );
}

// Somente campos de estado e data já associados ao contato. Sem notas privadas, URLs ou prazos jurídicos.
export function businessSummary(
  groups: BusinessConversationGroup[],
  allowed: VerticalId[],
) {
  return groups.flatMap(({ module, records }) => {
    if (!isVerticalId(module) || !allowed.includes(module) || !records.length)
      return [];
    return [
      {
        modulo: verticalCatalog[module].name,
        registros: records.slice(0, 5).map((r) => ({
          situacao: r.status?.slice(0, 80),
          referencia:
            module === "food" ||
            module === "agro" ||
            module === "projects" ||
            module === "agency"
              ? r.title.slice(0, 100)
              : undefined,
          data:
            module !== "legal" && r.date
              ? { tipo: r.date.label, valor: r.date.value }
              : undefined,
        })),
      },
    ];
  });
}
