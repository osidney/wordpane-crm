import { profileScenarios } from "./agent-expertise";
import { type Agent, type Scene, type Team } from "./agent-team";
import type { Template } from "./agent-catalog";

// Isolated profile test: discard live routing, other agents, personal photos and shifts.
// Only the copy in this simulation can respond. No save, publish or action requests.
export function templateCase(
  profile: Agent,
  scenario: Template["scenarios"][number],
  index: number,
) {
  const policy = { ...profile.policy };
  delete policy.photo;
  delete policy.days;
  delete policy.exceptions;
  const scene: Scene = {
    channel: "test",
    text: scenario.text,
    funnel: "",
    stage: "",
    previous: "",
    hour: 10,
  };
  const config: Team = {
    enabled: true,
    agents: [{ ...profile, enabled: true, policy }],
    links: [],
    channels: { test: "copilot" },
    rules: [
      {
        id: "template-test",
        agent: profile.id,
        channel: "test",
        funnel: "",
        stage: "",
        enabled: true,
        keywords: "",
        from: 0,
        until: 24,
        priority: 1,
      },
    ],
  };
  return {
    op: "simulate" as const,
    model: true,
    config,
    scene,
    templateCase: index,
  };
}

export function scenarioExpectation(
  catalog: Template[],
  team: Team,
  scene: Scene,
  index: number,
) {
  if (team.agents.length !== 1 || scene.channel !== "test") return;
  const slug = team.agents[0]?.policy?.template;
  const scenario = profileScenarios(team.agents[0]!, catalog.find((t) => t.slug === slug)?.scenarios)[index];
  return scenario?.text === scene.text ? scenario.expected : undefined;
}

export type LabCost = { total: number; pending: number; amount: number | null };

export function labCost(cost?: LabCost) {
  if (!cost?.total) return "Custo indisponível";
  const price =
    cost.amount == null
      ? null
      : cost.amount.toLocaleString("pt-BR", {
          style: "currency",
          currency: "BRL",
          maximumFractionDigits: 6,
        });
  if (cost.pending)
    return (
      (price ? price + " parcial · " : "") +
      cost.pending +
      (cost.pending === 1 ? " preço pendente" : " preços pendentes")
    );
  return price ?? "Custo indisponível";
}
