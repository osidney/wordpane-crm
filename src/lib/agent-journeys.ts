import { z } from "zod";
import {
  eligible,
  route,
  sceneSchema,
  type Scene,
  type Team,
} from "./agent-team";

export const journeySchema = sceneSchema
  .omit({ previous: true, text: true })
  .extend({
    date: z.iso.date(),
    persona: z.string().trim().min(1).max(80),
    turns: z
      .array(
        z.object({
          text: z.string().trim().min(1).max(1000),
          expected: z.string().max(160),
        }),
      )
      .min(1)
      .max(12),
  });
export type Journey = z.infer<typeof journeySchema>;
export const characters = [
  {
    name: "Compradora indecisa",
    messages: [
      "Olá, estou conhecendo a empresa.",
      "Quanto custa? Pode enviar uma proposta?",
      "Vou avaliar. Quero um atendente.",
    ],
  },
  {
    name: "Cliente insatisfeito",
    messages: [
      "Já sou cliente.",
      "Estou com um problema e preciso de suporte.",
      "Já tentei resolver, quero falar com humano.",
    ],
  },
  {
    name: "Gestor com urgência",
    messages: [
      "Preciso de orçamento hoje.",
      "Estou com um erro no pagamento.",
      "Pode me ajudar com a proposta?",
    ],
  },
  { name: "Personalizado", messages: [""] },
];
export function script(index: number): Pick<Journey, "persona" | "turns"> {
  const character = characters[index]!;
  return {
    persona: character.name,
    turns: character.messages.map((text) => ({ text, expected: "" })),
  };
}

// Probe the same routing function with one rule or link at a time so that
// accent handling, word boundaries and schedule filters stay in one place.
function conflicts(team: Team, scene: Scene) {
  if (
    !team.enabled ||
    !team.channels[scene.channel] ||
    team.channels[scene.channel] === "human"
  )
    return [];
  const matched = eligible(team, scene)
    .filter((r) => {
      const decision = route(
        { ...team, rules: [r], links: [] },
        { ...scene, previous: "" },
      );
      return (
        decision.agent ||
        decision.reason.startsWith("Transferência para a equipe por regra")
      );
    })
    .sort((a, b) => a.priority - b.priority);
  const first = matched[0];
  const problems: string[] = [];
  if (first) {
    const names = (ids: string[]) =>
      [...new Set(ids)]
        .map((id) => team.agents.find((a) => a.id === id)?.name)
        .join(", ");
    const tied = matched.filter((r) => r.priority === first.priority);
    if (tied.some((r) => r.agent !== first.agent))
      problems.push(
        "Empate na prioridade " +
          first.priority +
          " entre " +
          names(tied.map((r) => r.agent)) +
          ". Defina prioridades diferentes.",
      );
    const hidden = matched.filter(
      (r) =>
        r.agent !== first.agent && r.priority > first.priority && r.keywords,
    );
    if (!first.keywords && hidden.length && !scene.previous)
      problems.push(
        "A regra geral vem antes da intenção de " +
          names(hidden.map((r) => r.agent)) +
          ". Reveja a ordem das regras.",
      );
  }
  const links = team.links.filter((l) => {
    const d = route({ ...team, links: [l] }, scene);
    return d.link === l || d.reason.startsWith("Destino indisponível");
  });
  if (links.length > 1)
    problems.push(
      "Há " +
        links.length +
        " transferências para a mesma mensagem. A primeira prevalece.",
    );
  return problems;
}
export function runJourney(config: Team, scenario: Journey) {
  const { turns, ...context } = journeySchema.parse(scenario);
  const team =
    context.channel === "test"
      ? {
          ...config,
          enabled: true,
          channels: { ...config.channels, test: "auto" as const },
        }
      : config;
  const handled: string[] = [];
  const counts = new Map<string, number>();
  let ended = false;
  return turns.map(({ text, expected }) => {
    if (ended)
      return {
        text,
        expected,
        target: "",
        reason: "Etapa ignorada após encaminhamento humano.",
        warnings: [],
        passed: null,
        review: false,
      };
    const scene = { ...context, previous: handled.at(-1) ?? "", text };
    const d = route(team, scene);
    const agent = d.agent;
    const cycle =
      !!agent && handled.at(-2) === agent.id && handled.at(-1) !== agent.id;
    const limit = agent?.policy?.maxTurns;
    const exceeded = !!(agent && limit && (counts.get(agent.id) ?? 0) >= limit);
    const target = (!cycle && !exceeded && agent?.id) || "human";
    const reason = cycle
      ? "Retorno circular evitado"
      : exceeded
        ? "Limite de interações desta jornada atingido"
        : d.reason;
    const warnings = conflicts(team, scene);
    if (cycle)
      warnings.push(
        "O atendimento voltaria ao penúltimo agente. Revise as transferências.",
      );
    if (d.reason.startsWith("Destino indisponível"))
      warnings.push("Confira o canal, o horário e a etapa do destino.");
    if (target === "human") ended = true;
    else {
      handled.push(target);
      counts.set(target, (counts.get(target) ?? 0) + 1);
    }
    return {
      text,
      expected,
      target,
      reason,
      warnings,
      passed: expected ? target === expected : null,
      review:
        target !== "human" &&
        (d.mode === "copilot" || d.link?.mode === "review" || !!d.link?.stage),
    };
  });
}
