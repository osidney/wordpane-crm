import { addDaysISO } from "@/lib/time/slots";
export const periods = {
  today: "Hoje",
  week: "Esta semana",
  month: "Este mês",
  rolling: "Últimos 30 dias",
};
export type Range = keyof typeof periods;
export function startDate(day: string, range: Range) {
  if (range === "today") return day;
  if (range === "month") return day.slice(0, 8) + "01";
  return addDaysISO(
    day,
    range === "week"
      ? -((new Date(day + "T12:00:00Z").getUTCDay() + 6) % 7)
      : -29,
  );
}
export function money(cents: number, currency = "BRL") {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency }).format(
    cents / 100,
  );
}
export function trend(current: number, previous: number) {
  if (!previous)
    return current
      ? "Sem base anterior para comparar."
      : "Nenhum registro nos dois períodos.";
  const pct = ((current - previous) * 100) / previous;
  return pct === 0
    ? "Mesmo resultado do período anterior."
    : (pct > 0 ? "Alta" : "Queda") +
        " de " +
        Math.abs(pct).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) +
        "% em relação ao período anterior.";
}
export const topics = {
  sales: "Vendas",
  cash: "Recebimentos",
  radar: "Oportunidades",
  agenda: "Agenda",
  task: "Tarefas",
  service: "Atendimento",
  proposal: "Propostas",
  retention: "Retenção",
  goals: "Metas",
  ads: "Marketing",
  contract: "Contratos",
  plan: "Plano",
  client: "Clientes",
  team: "Equipe",
  campaign: "Campanhas",
};
export type Topic = keyof typeof topics;
export function intent(q: string) {
  const text = q.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const range: Range = /hoje/.test(text)
    ? "today"
    : /semana/.test(text)
      ? "week"
      : /mes\b/.test(text)
        ? "month"
        : "rolling";
  const rules: [Topic, RegExp][] = [
    ["ads", /\bads\b/],
    ["goals", /metas?\b|objetivo/],
    ["proposal", /proposta|orcamento/],
    ["retention", /cancel|risco de sair|insatis|churn|retenc/],
    [
      "ads",
      /anuncio|trafego|marketing|roas|campanha.*(prejuizo|retorno|lucro|gast|rentav)/,
    ],
    ["campaign", /campanha/],
    ["cash", /receb|cobranc|pagamento|inadimpl|fatura/],
    ["contract", /contrato|assinatur|renova/],
    ["agenda", /agenda|reuniao|reunioes|compromiss/],
    ["task", /tarefa|prazo/],
    ["team", /vendedor|equipe|agente/],
    ["service", /sla|respost|atend|espera|conversa/],
    ["radar", /recuper|oportunidade|parad|risco|esquec|follow.up|retom/],
    ["sales", /vend|venda|fatura|ganh|negocio|negociac|lead/],
    ["plan", /prioridade|resumo|plano|meu dia|fazer hoje|gestor/],
    ["client", /cliente|contato|historico|memoria/],
  ];
  return {
    range,
    topic: rules.find(([, pattern]) => pattern.test(text))?.[0],
    tomorrow: /amanha/.test(text),
  };
}
