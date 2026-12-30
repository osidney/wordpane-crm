import { expect, it } from "vitest";
import { assessEvidence, type CommercialItem } from "@/lib/agent-evidence";

const base: CommercialItem = {
  kind: "catalog",
  id: "base",
  name: "Plano Horizonte",
  cents: 32500,
  terms: "Gestão em 1 canal, 8 posts por mês e fidelidade de 6 meses.",
};
const pro: CommercialItem = {
  ...base,
  id: "pro",
  name: "Plano Horizonte Pro",
  cents: 82500,
  terms:
    "Gestão em 2 canais, 12 posts por mês, prazo de 24 horas e 10% de desconto.",
};
const quote: CommercialItem = {
  ...base,
  kind: "proposal",
  id: "quote",
  cents: 25000,
  terms: "Válida até 20/03/2027.",
};
const check = (reply: string, text = "Qual o preço do Plano Horizonte?") =>
  assessEvidence({
    text,
    reply,
    catalog: "loaded",
    entries: [base, pro, quote],
    hits: [],
  });
const price = "O Plano Horizonte custa R$ 325,00 por mês";
const invite = "Topa um bate-papo de 30 min com a nossa consultora?";

it.each([
  "É possível acompanhar as solicitações de orçamento. " + invite,
  "Quando chega um orçamento, vocês tentam novamente em 24 horas?",
  "Vocês costumam retomar o contato em 2 dias?",
  "Vocês conseguem responder aos pedidos de orçamento em até 30 minutos?",
  "Você tem 15 minutos para conversarmos sobre o orçamento?",
  "Podemos falar sobre o orçamento amanhã às 15h30?",
])(
  "não transforma perguntas de diagnóstico ou convites em ofertas: %s",
  (reply) => {
    const result = assessEvidence({
      text: "Ainda não temos uma rotina de acompanhamento.",
      reply,
      catalog: "forbidden",
      entries: [],
      hits: [],
    });
    expect(result.outcome).toBe("available");
  },
);

it.each([
  invite,
  "Podemos marcar uma conversa de 30 minutos amanhã às 14h?",
  "Posso agendar uma demonstração de 20 min às 15:30?",
  "Podemos marcar um horário em 20/03/2027 às 14h30?",
  "Tenho horário às 9h ou às 10h30. Qual prefere?",
  "Topa uma reunião de 1 hora?",
  "Que tal uma conversa de 30 min amanhã às 16h?",
  "Posso te ajudar com a proposta?",
  "Posso te enviar uma proposta?",
])("mantém o preço identificado e permite o convite: %s", (invitation) => {
  expect(
    check(price + ", com fidelidade de 6 meses. " + invitation),
  ).toMatchObject({
    outcome: "verified",
    matched: [base.name],
  });
});

it("valida os números comerciais em cada trecho da comparação", () => {
  const text = "Compare o Plano Horizonte e o Plano Horizonte Pro.";
  const tiers =
    "Plano Horizonte por R$ 325 com 1 canal e 8 posts. " +
    "Plano Horizonte Pro por R$ 825 com 2 canais e 12 posts, entrega em 24 horas e 10% de desconto. " +
    invite;
  expect(check(tiers, text).matched).toEqual([base.name, pro.name]);
  for (const wrong of [
    tiers.replace("1 canal", "2 canais"),
    tiers.replace("8 posts", "12 posts"),
    tiers.replace("24 horas", "48 horas"),
    tiers.replace("10%", "20%"),
  ])
    expect(check(wrong, text).outcome).toBe("blocked");
});

it.each([
  "2 canais",
  "12 posts",
  "12 meses de fidelidade",
  "12 parcelas",
  "15% de desconto",
  "entrega em 30 minutos",
  "prazo de 24 horas",
])("verifica a condição mesmo se o preço estiver correto: %s", (term) => {
  expect(check(price + ", com " + term + ". " + invite)).toMatchObject({
    outcome: "blocked",
    reason: "condition",
  });
});

it.each([
  "O Plano Horizonte inclui 2 canais.",
  "O Plano Horizonte inclui 12 posts.",
  "Garantimos a entrega em 24 horas. Tudo bem para vocês?",
  "Vocês querem que a gente entregue em 24 horas?",
  "Vocês aceitam desconto de 10%?",
  "Podemos marcar uma reunião com entrega em 30 minutos?",
  "Podemos agendar com pagamento em 2 dias?",
  "O prazo é de 30 min para a reunião.",
  "O Plano Horizonte custa R$ 30 min para uma conversa.",
  "Topa um bate-papo de R$ 30 minutos?",
  "Topa um bate-papo de 30 minutos por R$ 999?",
  "Topa um bate-papo de 30 min? O preço é 999.",
  "O Plano Horizonte custa R$ 325 e a entrada é de R$ 30.",
  "O Plano Horizonte custa R$ 325. Total de R$ 325.",
  "O Plano Horizonte custa 3x de R$ 325,00.",
  "O Plano Horizonte custa € 325.",
  "O Plano Horizonte custa R$ 325 mil.",
  "O Plano Horizonte custa R$ 325,00. Protocolo 99.",
  "O Plano Horizonte custa R$ 325,00 e inclui a reunião de 30 min por 19.",
])("não esconde preço, quantidade ou prazo indevidos: %s", (reply) => {
  expect(check(reply).outcome).toBe("blocked");
});

it("não dispensa a proposta pessoal nem autoriza o valor de tabela em seu lugar", () => {
  const query = "Qual o valor da minha proposta do Plano Horizonte?";
  expect(check(price + ". Posso ajudar com a proposta?", query).outcome).toBe(
    "blocked",
  );
  expect(
    check("A sua proposta do Plano Horizonte é de R$ 325. " + invite).outcome,
  ).toBe("blocked");
  expect(
    check(
      "Sua proposta do Plano Horizonte é de R$ 250, válida até 20/03/2027. " +
        invite,
      query,
    ).outcome,
  ).toBe("verified");
  expect(
    check(
      "Sua proposta do Plano Horizonte é de R$ 250, válida até 21/03/2027. " +
        invite,
      query,
    ).outcome,
  ).toBe("blocked");
});

it.each(["grátis", "gratuito", "sem custo", "R$ 0,00"])(
  "exige gratuidade confirmada para dizer %s",
  (label) => {
    const confirm = (cents: number | null) =>
      assessEvidence({
        text: "Qual o preço?",
        reply: "O Plano Horizonte é " + label + ".",
        hits: [],
        catalog: "loaded",
        entries: [{ ...base, cents }],
      }).outcome;
    expect(confirm(null)).toBe("blocked");
    expect(confirm(32500)).toBe("blocked");
    expect(confirm(0)).toBe("verified");
  },
);

it("mantém a fidelidade e o convite na mesma frase", () => {
  expect(
    check(price + " com fidelidade de 6 meses, topa uma conversa de 30 min?")
      .outcome,
  ).toBe("verified");
});

it.each([
  "Seu código é 325.",
  "Protocolo: 325.",
  "Plano Horizonte custa R$ 325,00. Pode ser às 12h por R$ **30 min**?",
  "A reunião de 30 min tem custo de 99 reais.",
  "O Plano Horizonte sai por R$ 325 com um desconto de 10 por cento.",
])(
  "não confunde identificadores ou números malformados com preço confirmado: %s",
  (reply) => {
    expect(check(reply).outcome).toBe("blocked");
  },
);

it.each([
  "A sua proposta do Plano Horizonte por R$ 325. Posso enviar uma proposta?",
  "Posso enviar a proposta anterior? Ela custa R$ 325.",
  "Plano Horizonte custa R$ 325 e há desconto por 6 meses.",
  "Plano Horizonte inclui uma reunião de 30 minutos por mês.",
  "Plano Horizonte com dois canais.",
  "Plano Horizonte com doze posts.",
  "Plano Horizonte com vinte e oito posts.",
  "Plano Horizonte com prazo de entrega de 6 meses.",
  "Plano Horizonte por R$ - 325.",
  "O especialista vai responder em 2 dias ao pedido de reunião.",
  "Plano Horizonte sai por R$ 325 de entrada.",
  "A parcela é R$ 325.",
  "325 dólares.",
])(
  "bloqueia condições indevidas mesmo com uma referência correta: %s",
  (reply) => {
    expect(check(reply).outcome).toBe("blocked");
  },
);

it("mantém a correspondência de quantidades no texto por extenso", () => {
  expect(check(price + ", com um canal e oito posts. " + invite).outcome).toBe(
    "verified",
  );
  expect(
    check(
      "Vocês usam 2 canais para receber orçamentos?",
      "Estamos avaliando opções.",
    ).outcome,
  ).toBe("available");
});

it("reconhece data de agendamento sem confundir a validade de uma proposta", () => {
  expect(
    check(price + ". Posso agendar uma conversa em 21/03 às 14h?").outcome,
  ).toBe("verified");
  expect(check(price + ". Promoção válida até 21/03. " + invite).outcome).toBe(
    "blocked",
  );
});

it("não confunde desconto e juros, mesmo com o mesmo percentual", () => {
  const text = "Qual o valor do Plano Horizonte Pro?";
  expect(
    check("Plano Horizonte Pro por R$ 825 com 10% de juros.", text).outcome,
  ).toBe("blocked");
  expect(
    check("Plano Horizonte Pro por R$ 825 com desconto de 10%.", text).outcome,
  ).toBe("verified");
});

it("usa a quantidade explícita no nome e a fidelidade mínima da descrição", () => {
  const item = {
    ...base,
    name: "Suporte em Dois Canais",
    terms: "Fidelidade mínima: 6 meses.",
  };
  const validate = (channels: number) =>
    assessEvidence({
      catalog: "loaded",
      entries: [item],
      text: "Quanto custa o Suporte em Dois Canais?",
      reply:
        "Custa R$ 325, inclui " +
        channels +
        " canais e exige fidelidade de 6 meses.",
      hits: [],
    });
  expect(validate(2).outcome).toBe("verified");
  expect(validate(3).outcome).toBe("blocked");
});

it.each([
  "fidelidade: 6 meses",
  "fidelidade mínima de 6 meses",
  "Fidelidade de 6 meses",
  "“FIDELIDADE”: “6 meses”",
])(
  "reconhece fidelidade com variação de grafia sem trocar o prazo: %s",
  (terms) => {
    const validate = (reply: string) =>
      assessEvidence({
        catalog: "loaded",
        entries: [{ ...base, terms }],
        text: "Quanto custa o Plano Horizonte?",
        reply: price + ". " + reply,
        hits: [],
      }).outcome;
    expect(validate("Fidelidade de 6 meses.")).toBe("verified");
    expect(check(price + ". " + terms).outcome).toBe("verified");
    expect(validate("Fidelidade de 12 meses.")).toBe("blocked");
    expect(validate("Entrega em 6 meses.")).toBe("blocked");
  },
);
