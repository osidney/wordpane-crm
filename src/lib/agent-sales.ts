export const heatNames = ["Indeterminado", "Frio", "Morno", "Quente"] as const;
export const objections = ["Preço", "Prazo", "Outra"] as const;
export type Evidence = { id: string; text: string; date: string };
export type Review = {
  value: string;
  message: string | null;
  decision: "manual" | "draft" | "accepted" | "rejected";
  text: string;
  revision: number;
  reviewer: string | null;
};
const fold = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
export function interest(messages: Evidence[]) {
  for (const m of messages) {
    const t = fold(m.text);
    if (
      /\b(nao (tenho interesse|quero|vou|preciso)|sem interesse|pare de enviar|desisti|agora nao|mais tarde|depois eu vejo|sair)\b/.test(
        t,
      )
    )
      return {
        value: "Frio",
        reason: "Recusa ou adiamento explícito",
        message: m.id,
      };
    if (/\b(nao|nunca|talvez)\b/.test(t)) continue;
    if (
      /\b(quero (comprar|fechar|contratar|assinar|pagar)|vamos fechar|pode (emitir|gerar|mandar) (o |a )?(contrato|pix|boleto)|como (pago|faco para pagar)|me (manda|envia) (o )?(pix|link de pagamento))\b/.test(
        t,
      )
    )
      return {
        value: "Quente",
        reason: "Pedido de compra, contrato ou pagamento",
        message: m.id,
      };
    if (
      /\b(quanto custa|preco|valor|orcamento|demonstracao|proposta|tenho interesse|parcelamento|prazos?|planos?|desconto|caro)\b/.test(
        t,
      )
    )
      return {
        value: "Morno",
        reason: "Consulta sobre a oferta ou condições",
        message: m.id,
      };
  }
  return {
    value: "Indeterminado",
    reason: "Sem sinal explícito de compra nas mensagens recentes.",
    message: null,
  };
}
export function objection(text: string) {
  const t = fold(text);
  if (
    /\b(caro|cara demais|desconto|fora do (meu )?orcamento|preco alto|nao cabe)\b/.test(
      t,
    )
  )
    return "Preço";
  if (
    /\b(demora|demorado|prazo longo|preciso antes|muito tarde|nao posso esperar)\b/.test(
      t,
    )
  )
    return "Prazo";
  return "Outra";
}
export const suggestions = {
  Preço:
    "Qual faixa de investimento faz sentido para você? Posso conferir as opções disponíveis.",
  Prazo:
    "Qual é a sua data limite? Vou verificar a disponibilidade antes de confirmar.",
  Outra: "O que você gostaria de esclarecer antes de avançarmos?",
};
export function forecast(
  train: number,
  won: number,
  test: number,
  testWon: number,
) {
  const valid = train >= 30 && test >= 10 && won > 0 && won < train;
  return {
    train,
    test,
    chance: valid ? Math.round((100 * won) / train) : null,
    error: valid
      ? Math.round(1000 * Math.abs(won / train - testWon / test)) / 10
      : null,
  };
}
export type SalesDetail = {
  messages: Evidence[];
  reviews: Review[];
  heat: ReturnType<typeof interest>;
  prediction: ReturnType<typeof forecast> & {
    start: string;
    split: string;
    end: string;
  };
};
