export const dimensions = {
  channel: "Canal de entrada",
  hour: "Horário de entrada",
  strategy: "Estratégia da IA",
  agent: "Agente",
};
export type Dimension = keyof typeof dimensions;
export type Observation = {
  prior: boolean;
  channel: string;
  hour: number;
  agent: string | null;
  strategy: string | null;
  won: boolean;
  paid: number;
};
const actions = new Map(
  Object.entries({
    none: "Resposta direta",
    human: "Transferência",
    qualify: "Qualificação",
    stage: "Mudança de etapa",
    task: "Tarefa",
    followup: "Retomada",
    booking: "Agendamento",
    offer: "Oferta",
    billing: "Cobrança",
    discount: "Negociação",
  }),
);
const prompts: Record<Dimension, [string, string]> = {
  channel: [
    "Quero saber como funciona e quanto custa. Pode me ajudar por aqui?",
    "Ao receber uma consulta pelo canal de entrada, responda à dúvida com base no catálogo e ofereça um único próximo passo pelo próprio canal.",
  ],
  hour: [
    "Estou com pouco tempo agora. Como podemos continuar depois?",
    "Se o cliente tiver pouco tempo, resuma a opção mais relevante e pergunte qual horário prefere para continuar, sem prometer disponibilidade.",
  ],
  strategy: [
    "Ainda estou em dúvida. Qual seria o próximo passo?",
    "Antes de sugerir uma ação comercial, pergunte o que falta para a decisão e ofereça um passo compatível com a necessidade informada.",
  ],
  agent: [
    "Já vi algumas opções. Qual delas atende melhor ao meu caso?",
    "Confirme o critério de escolha do cliente antes de recomendar uma opção do catálogo e explique como ela atende ao critério informado.",
  ],
};
function blank() {
  return { leads: 0, won: 0, payers: 0, paid: 0, assisted: 0, assistedPaid: 0 };
}
type Counts = ReturnType<typeof blank>;
function count(m: Counts, r: Observation) {
  m.leads++;
  m.won += Number(r.won);
  m.payers += Number(r.paid > 0);
  m.paid += r.paid;
  if (r.agent) {
    m.assisted++;
    m.assistedPaid += r.paid;
  }
}
export function conversion(m: Counts) {
  return m.leads ? (100 * m.payers) / m.leads : null;
}
export function economics(
  m: Counts,
  spend: number,
  usage: { cost: number; pending: number; events: number },
) {
  const complete = !usage.pending && (usage.events > 0 || !m.assisted);
  const balance = m.paid - spend - usage.cost;
  return {
    balance: complete ? balance : null,
    margin: complete && m.paid ? (100 * balance) / m.paid : null,
    aiReturn: complete && usage.cost > 0 ? m.assistedPaid / usage.cost : null,
  };
}
export function summarize(
  rows: Observation[],
  agents: { id: string; name: string }[],
) {
  const labels = new Map(agents.map((a) => [a.id, a.name]));
  const current = blank(),
    previous = blank();
  for (const r of rows) count(r.prior ? previous : current, r);
  const groups = (Object.keys(dimensions) as Dimension[]).map((dimension) => {
    const splits = new Map<
      string,
      { key: string; label: string; current: Counts; previous: Counts }
    >();
    for (const r of rows) {
      const label =
        dimension === "channel"
          ? r.channel
          : dimension === "hour"
            ? ["00h–05h", "06h–11h", "12h–17h", "18h–23h"][
                Math.floor(r.hour / 6)
              ]!
            : !r.agent
              ? "Sem envio de IA"
              : dimension === "agent"
                ? (labels.get(r.agent) ??
                  "Agente anterior · " + r.agent.slice(0, 8))
                : (actions.get(r.strategy ?? "") ?? "Ação não identificada");
      const key = dimension === "agent" ? (r.agent ?? "") : label;
      const m = splits.get(key) ?? {
        key,
        label,
        current: blank(),
        previous: blank(),
      };
      count(r.prior ? m.previous : m.current, r);
      splits.set(key, m);
    }
    return {
      dimension,
      items: [...splits.values()].sort(
        (a, b) =>
          b.current.leads - a.current.leads || a.key.localeCompare(b.key),
      ),
    };
  });
  return { current, previous, groups };
}
export function hypothesis(
  dimension: Dimension,
  item: ReturnType<typeof summarize>["groups"][number]["items"][number],
) {
  const [question, correction] = prompts[dimension];
  const m = item.current;
  if (m.leads < 5) return null;
  const goal = Math.min(m.leads, m.payers + 1);
  const target = goal === m.payers ? "manter" : "alcançar";
  const reason =
    dimensions[dimension] +
    " · " +
    item.label +
    ". Nos próximos " +
    m.leads +
    " leads deste grupo, testar se a orientação ajuda a " +
    target +
    " " +
    goal +
    " pagantes. Compare grupos de mesmo tamanho e prazo de observação.";
  const original =
    "Base de comparação: " +
    m.payers +
    " pagantes em " +
    m.leads +
    " leads. Período anterior: " +
    item.previous.payers +
    " em " +
    item.previous.leads +
    ".";
  return { question, correction, reason, original };
}
