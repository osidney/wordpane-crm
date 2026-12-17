export const signals = {
  overdue: {
    points: 40,
    label: "Ação atrasada",
    suggestion: "Confira o compromisso vencido e combine um novo prazo.",
  },
  unread: {
    points: 25,
    label: "Mensagens não lidas",
    suggestion: "Leia a conversa e verifique se o cliente aguarda resposta.",
  },
  high: {
    points: 20,
    label: "Prioridade alta",
    suggestion: "Confirme o interesse do cliente e alinhe a próxima etapa.",
  },
  idle: {
    points: 10,
    label: "7 dias sem atividade",
    suggestion: "Revise o histórico e avalie se cabe retomar o contato.",
  },
  missing: {
    points: 5,
    label: "Sem prazo",
    suggestion: "Defina uma data para a próxima ação comercial.",
  },
} as const;

export type Signals = Record<keyof typeof signals, boolean>;
export const keys = Object.keys(signals) as (keyof Signals)[];
export function assess(input: Signals) {
  const active = keys.filter((key) => input[key]).map((key) => signals[key]);
  return {
    score: active.reduce((sum, s) => sum + s.points, 0),
    reasons: active.map((s) => s.label + " +" + s.points),
    suggestion: active[0]?.suggestion ?? "Acompanhe o prazo combinado.",
  };
}
export type Opportunity = ReturnType<typeof assess> & {
  stage: string;
  conversation: string;
  name: string;
};

// Somente ações que param na revisão de uma pessoa.
export function recoveryPlan(
  conversation: string,
  hours: number,
  mode: string,
) {
  if (!conversation || !Number.isInteger(hours) || hours < 1 || hours > 720)
    return null;
  if (mode !== "manual" && mode !== "review") return null;
  return {
    op: "create" as const,
    conversation,
    title: "Retomada comercial",
    steps: [{ hours, mode: mode as "manual" | "review" }],
  };
}
