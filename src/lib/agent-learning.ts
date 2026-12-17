import type { Team } from "./agent-team";

export type LearningState = "pending" | "approved" | "rejected" | "reverted";
export type LearningRow = {
  turn_id: string;
  agent: string;
  source: "correction" | "question";
  state: LearningState;
  revision: number;
  created_at: string;
  repeats: number;
  question: string;
  original: string;
  correction: string;
  reason: string;
  run?: LearningRun;
  trail: {
    actor: string;
    manual?: boolean;
    test?: string;
    at: string;
    state: LearningState;
    reason: string;
    text: string;
    revision: number;
  }[];
};

export function redactLearning(text: string, name = "") {
  let value = text
    .slice(0, 4096)
    .normalize("NFKC")
    .replace(
      /https?:\/\/\S+|www\.\S+|\S+@\S+|@\S+|\+?\d(?:[\d.\s()/-]*\d){4,}|\b(?:cpf|cnpj|senha|cep|token|rg|pix)\s*[:=]?\s*\S+/giu,
      "[oculto]",
    );
  for (const word of name
    .normalize("NFKC")
    .split(/\s+/)
    .filter((w) => w.length > 2))
    value = value.replace(
      new RegExp(
        "(?<![\\p{L}\\p{N}])" +
          word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
          "(?![\\p{L}\\p{N}])",
        "giu",
      ),
      "[oculto]",
    );
  return value
    .replace(
      /\b(me chamo|meu nome é|moro (?:na|em)|endereço)\s*:?[^,;.!?\n]+/giu,
      "[oculto]",
    )
    .trim()
    .slice(0, 2000);
}

export function learningDraft(
  team: Team,
  id: string,
  text: string,
  remove = false,
) {
  const profile = team.agents.find((a) => a.id === id);
  if (!profile || !text.trim()) return null;
  const block = "Orientação revisada · " + text.trim();
  const parts = profile.instructions.split("\n\n");
  const exists = parts.includes(block);
  if (exists === !remove) return null;
  const instructions = remove
    ? parts.filter((line) => line !== block).join("\n\n")
    : [profile.instructions, block].filter(Boolean).join("\n\n");
  if (instructions.length > 6000) return null;
  return {
    ...team,
    agents: team.agents.map((a) =>
      a === profile ? { ...a, instructions } : a,
    ),
  };
}

export function learningIssue(text: string) {
  const clean = text.trim();
  if (!clean) return "Escreva a orientação antes de aprovar.";
  if (/\r|\n/.test(clean) || clean.length > 2000)
    return "Escreva uma única linha de até 2.000 caracteres.";
  if (clean.includes("[oculto]") || redactLearning(clean) !== clean)
    return "Remova dados pessoais, links e trechos ocultos antes de aprovar.";
  return "";
}

export type LearningProbe = {
  question: string;
  before: string;
  after: string;
  beforeScore: number;
  afterScore: number;
  assessment: string;
  ok: boolean;
};
export type LearningRun = {
  id: string;
  revision: number;
  at: string;
  cases: LearningProbe[];
  passed: boolean;
  minimum: number;
  text: string;
};
export type LearningStats = Record<LearningState | "tested" | "passed", number>;
export function learningPass(before: number, after: number, minimum: number) {
  return after >= minimum && after >= before;
}
