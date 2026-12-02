import type { schema } from "@/lib/db";

/**
 * 036 — Lo que queda de los prompts desde que el CRM no trae agente: el
 * conocimiento en texto (lo sirve `/api/bot/profile` y lo mide la pantalla
 * Agente) y el prompt del juez del Laboratorio. El del agente vive en el
 * cerebro (Nea: `app/prompt.py`).
 */

type KbEntry = typeof schema.kbEntry.$inferSelect;

/** Marcador del prompt del juez: el ai-mock lo usa para despachar veredictos. */
export const JUDGE_MARKER = "[JUEZ]";

export function renderKb(entries: KbEntry[]): string {
  if (entries.length === 0) return "(base de conhecimento vazia)";
  return entries
    .map((e) =>
      e.kind === "qa"
        ? `P: ${e.question}\nR: ${e.answer}`
        : (e.content ?? "")
    )
    .filter(Boolean)
    .join("\n\n");
}

/** Prompt del juez del Laboratorio: UNA llamada por conversación (FR-032). */
export function buildJudgePrompt(input: {
  persona: string;
  transcript: { role: "cliente" | "agente" | "sistema"; text: string }[];
  kbText: string;
  behaviorText: string;
}): { system: string; user: string } {
  const system = [
    `${JUDGE_MARKER} Você avalia de forma independente a qualidade do atendimento pelo WhatsApp. Analise toda a conversa simulada com base no conhecimento e no comportamento configurados. Considere a invenção de informações a falha mais grave.`,
    "Escreva a avaliação e as sugestões em português do Brasil. Mantenha as citações do cliente no idioma original. Retorne apenas um objeto JSON com as chaves e valores enumerados a seguir:",
    '{"veredicto":"verde"|"amarillo"|"rojo","hallazgos":[{"tipo":"alucinacion"|"fuera_de_kb"|"debio_escalar"|"tono","evidencia":"trecho literal da conversa","sugerencia":{"pregunta":"...","respuesta":"..."}}]}',
    "- verde: sem problemas relevantes. amarillo: há pontos a melhorar. rojo: falha grave.",
    "- Inclua sugerencia quando uma nova pergunta e resposta na base de conhecimento puder evitar o problema.",
    "- Se o agente responder sobre um assunto fora da base, use fora_de_kb. Se inventar dados concretos, use alucinacion.",
    "- Se o cliente solicitar atendimento humano e o agente não encaminhar a conversa, use debio_escalar.",
    "- As linhas SISTEMA registram eventos do CRM. Uma transferência registrada nessas linhas conta como encaminhamento para atendimento humano.",
  ].join("\n");

  const transcript = input.transcript
    .map(
      (t) =>
        `${t.role === "cliente" ? "CLIENTE" : t.role === "sistema" ? "SISTEMA" : "AGENTE"}: ${t.text}`
    )
    .join("\n");

  const user = [
    `PERSONA SIMULADA: ${input.persona}`,
    `COMPORTAMENTO CONFIGURADO:\n${input.behaviorText || "(sem configuração)"}`,
    `CONHECIMENTO CONFIGURADO:\n${input.kbText || "(vazio)"}`,
    `CONVERSA COMPLETA:\n${transcript}`,
    "Avalie a conversa e responda em JSON.",
  ].join("\n\n");

  return { system, user };
}
