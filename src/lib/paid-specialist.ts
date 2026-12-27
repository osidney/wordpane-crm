import type { Campaign } from "./marketing";
export const sameCampaign = (a: Campaign, b: Campaign) =>
  a.id === b.id && a.provider === b.provider && a.accountId === b.accountId;

export function advice(c: Campaign) {
  if (!c.spend)
    return "Sem investimento registrado. Confira o período e a sincronização.";
  if (!c.clicks && c.impressions >= 1000)
    return "Revise o objetivo e a medição de cliques. Teste uma chamada diferente antes de aumentar a verba.";
  if (!c.leads)
    return "Nenhum lead atribuído. Valide os identificadores do anúncio no formulário e na primeira conversa.";
  if (c.leads < 5)
    return "Amostra pequena. Acompanhe a qualificação antes de redistribuir investimento.";
  if (!c.qualified)
    return "Confira a configuração da etapa de qualificação e compare a promessa do anúncio com o atendimento.";
  if (!c.sales)
    return "Revise o intervalo até o primeiro contato e as propostas abertas com a equipe de vendas.";
  if (!c.revenue)
    return "Há vendas sem receita positiva atribuída. Verifique valores e moeda das negociações.";
  if (c.revenue < c.spend)
    return "A receita atribuída ainda não cobre o investimento. Confira o ciclo de vendas, a margem e os recebimentos.";
  return "Compare o retorno dos criativos e o custo por qualificado. Valide a margem antes de ampliar o investimento.";
}

// A simulation on historical spend, never a write or a promise of performance.
export function reallocation(
  c: Campaign,
  campaigns: Campaign[],
  percent: number,
) {
  if (
    !Number.isInteger(percent) ||
    percent < 1 ||
    percent > 20 ||
    c.spend <= 0 ||
    c.leads < 5 ||
    !c.qualified ||
    c.id === "ungrouped"
  )
    return;
  const recipient = campaigns
    .filter(
      (b) =>
        !sameCampaign(b, c) &&
        b.provider === c.provider &&
        b.accountId === c.accountId &&
        b.id !== "ungrouped" &&
        b.sales >= 2 &&
        b.leads >= 5 &&
        b.spend > 0 &&
        b.revenue > b.spend &&
        b.revenue / b.spend > c.revenue / c.spend,
    )
    .sort((a, b) => b.revenue / b.spend - a.revenue / a.spend)[0];
  if (!recipient) return;
  const sourceCents = Math.round(c.spend * 100),
    otherCents = Math.round(recipient.spend * 100);
  const cents = Math.floor(
    Math.min((sourceCents * percent) / 100, otherCents * 0.2),
  );
  if (cents < 1) return;
  return {
    recipient,
    amount: cents / 100,
    source: (sourceCents - cents) / 100,
    destination: (otherCents + cents) / 100,
  };
}
