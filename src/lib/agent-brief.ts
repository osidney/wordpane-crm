export const briefFields = [
  "Objetivo",
  "Dados confirmados",
  "Pendências",
  "Próximo passo",
] as const;
export const briefInstruction =
  "Em summary, prepare a passagem de atendimento em até 600 caracteres, uma linha para cada campo relevante nesta ordem: " +
  briefFields.map((s) => s + ": …").join(" / ") +
  ". Registre apenas fatos declarados, sem senhas, documentos pessoais ou dados financeiros. Omita o que não souber. Não descreva ações propostas como executadas. Mantenha o resumo interno fora de reply.";

export function splitBrief(summary: string) {
  const parts = summary
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const label = briefFields.find((key) => line.startsWith(key + ":"));
      return {
        label,
        value: label ? line.slice(label.length + 1).trim() : line,
      };
    });
  if (
    parts.some((part) => !part.label || !part.value) ||
    new Set(parts.map((p) => p.label)).size !== parts.length
  )
    return null;
  return parts;
}

type Scope = {
  memoryDigest?: string;
  business?: unknown[];
  catalog?: string;
  catalogDigest?: string;
  shop?: unknown[];
  food?: unknown;
  knowledge?: string;
  docs?: unknown[];
};
export function canShareBrief(previous: Scope, current: Scope) {
  if (previous.memoryDigest && previous.memoryDigest !== current.memoryDigest)
    return false;
  if (previous.shop?.length && JSON.stringify(previous.shop) !== JSON.stringify(current.shop)) return false;
  if (previous.food && JSON.stringify(previous.food) !== JSON.stringify(current.food)) return false;
  if (previous.catalog && (previous.catalog !== current.catalog ||
      previous.catalogDigest !== current.catalogDigest)) return false;
  if (
    previous.knowledge &&
    previous.knowledge !== "[]" &&
    previous.knowledge !== current.knowledge
  )
    return false;
  if (
    previous.business?.length &&
    JSON.stringify(previous.business) !== JSON.stringify(current.business)
  )
    return false;
  if (
    previous.docs?.length &&
    JSON.stringify(previous.docs) !== JSON.stringify(current.docs)
  )
    return false;
  return true;
}
