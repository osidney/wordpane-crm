// Persistir códigos estáveis, nunca a mensagem ou o texto livre do provedor.
export const TEAM_PAUSE_LABELS = {
  regra_equipe: "Uma regra de atendimento encaminhou a conversa para a equipe",
  sem_destino: "Nenhum agente disponível para esta conversa",
  coordenacao: "A coordenação não conseguiu confirmar o destino da conversa",
  limite_atendimentos: "O agente atingiu o limite de atendimentos em 24 horas",
  limite_orcamento: "O agente atingiu o orçamento mensal estimado",
  ciclo_agentes: "O CRM interrompeu uma sequência de transferências repetidas",
  audio_indisponivel: "O agente não pôde consultar a transcrição do áudio",
  revisao_documental: "A equipe precisa conferir a informação no documento",
} as const;

type TeamReason = keyof typeof TEAM_PAUSE_LABELS;
export const TEAM_PAUSE_CODES = Object.keys(TEAM_PAUSE_LABELS) as TeamReason[];

export type RoutingPause = Extract<TeamReason, "regra_equipe" | "sem_destino" | "coordenacao">;
export type TeamPauseReason = TeamReason | "cliente" | "modelo" | "sin_respuesta";

export function teamPauseReason(
  decision: { requestedHuman?: boolean; pauseReason?: RoutingPause },
  flags: {
    overBudget: boolean;
    cycle: boolean;
    limited: boolean;
    audioUnavailable: boolean;
    documentReview?: boolean;
    modelHandoff: boolean;
  },
): TeamPauseReason {
  if (decision.requestedHuman) return "cliente";
  if (flags.overBudget) return "limite_orcamento";
  if (flags.cycle) return "ciclo_agentes";
  if (flags.limited) return "limite_atendimentos";
  if (flags.audioUnavailable) return "audio_indisponivel";
  if (flags.documentReview) return "revisao_documental";
  if (flags.modelHandoff) return "modelo";
  return decision.pauseReason ?? "sin_respuesta";
}
