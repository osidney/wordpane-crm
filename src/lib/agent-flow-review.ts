import { available, type Rule, type Team } from "./agent-team";

export type FlowIssue = {
  ruleId: string;
  message: string;
  severity: "warning" | "error";
};

const hours = Array.from({ length: 24 }, (_, i) => i);
const weekdays = [0, 1, 2, 3, 4, 5, 6];

// Keep this comparison consistent with eligible() and its city normalization.
function scope(r: Rule) {
  return [
    r.channel,
    r.funnel,
    r.stage,
    r.leadPriority,
    r.city
      ?.toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim(),
  ];
}

function windowFor(r: Rule) {
  return hours.filter((h) =>
    r.from <= r.until ? h >= r.from && h < r.until : h >= r.from || h < r.until,
  );
}

// Only compare entry rules. A rule shadowed at entry can still enable a transfer.
export function reviewFlow(team: Team): FlowIssue[] {
  const issues: FlowIssue[] = [];
  const agents = new Map(team.agents.map((a) => [a.id, a]));
  const rules = [...team.rules].sort((a, b) => a.priority - b.priority);
  const candidates = rules.flatMap((rule, index) => {
    if (!rule.enabled) return [];
    const error = (message: string) =>
      issues.push({ ruleId: rule.id, severity: "error", message });
    const agent = agents.get(rule.agent);
    const days = agent?.policy?.days ?? weekdays;
    const hours = windowFor(rule);
    const before = issues.length;
    if (rule.agent !== "human" && !agent?.enabled)
      error("Escolha um agente ativo ou encaminhe para a equipe humana.");
    else if (!days.length)
      error(
        "O agente não tem dias de atendimento. Revise a disponibilidade do perfil.",
      );
    if (!hours.length)
      error("O intervalo está vazio. Ajuste o início ou o fim do atendimento.");
    if (rule.channel && rule.channel !== "test" && (team.channels[rule.channel] ?? "human") === "human")
      error(
        "A conexão atende somente com a equipe humana. O fluxo não é consultado nesse canal.",
      );
    return issues.length > before
      ? []
      : [{ rule, position: index + 1, scope: scope(rule), hours, days, agent }];
  });

  for (const [index, current] of candidates.entries()) {
    let tie = false;
    const warn = (message: string) =>
      issues.push({ ruleId: current.rule.id, severity: "warning", message });
    for (let j = 0; j < index; j++) {
      const prior = candidates[j]!;
      const tied = prior.rule.priority === current.rule.priority;
      if (prior.rule.keywords && (!tied || tie)) continue;
      if (
        prior.scope.some(
          (v, k) => v && current.scope[k] && v !== current.scope[k],
        )
      )
        continue;
      if (
        !current.days.some((day) => prior.days.includes(day)) ||
        !current.hours.some((h) => prior.hours.includes(h))
      )
        continue;
      if (tied && !tie) {
        warn(
          `Mesma prioridade da regra ${prior.position}. Se ambas se aplicarem, vale a primeira na lista.`,
        );
        tie = true;
      }
      if (
        prior.rule.keywords ||
        !prior.scope.every((v, k) => !v || v === current.scope[k]) ||
        !current.days.every((day) => prior.days.includes(day)) ||
        !current.hours.every((h) => prior.hours.includes(h))
      )
        continue;
      // An earlier rule's day off may be this rule's only opening.
      if (
        prior.agent?.policy?.exceptions?.some(
          (date) => !current.agent || available(current.agent, date),
        )
      )
        continue;
      warn(
        `A regra ${prior.position} já cobre todas as primeiras mensagens desta regra. Coloque a condição específica antes da geral.`,
      );
      break;
    }
  }
  return issues;
}
