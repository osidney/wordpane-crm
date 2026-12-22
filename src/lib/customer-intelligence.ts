import type { FinanceState } from "./finance-ledger";

export type Evidence = {
  at: string;
  source: string;
  text: string;
  thread?: string;
};
export type Turn = Evidence & {
  direction: "in" | "out";
  transcribed: boolean;
  chat: boolean;
};
export type Payment = Evidence & { state: FinanceState };
export type Contract = Evidence & { active: boolean; ends: string };
export type Review = Evidence & { score: number; reviewed: boolean };
export type History = {
  turns: Turn[];
  contracts: Contract[];
  payments: Payment[];
  reviews: Review[];
  consent: boolean | null;
  now: number;
  today: string;
  next?: Evidence;
};
const clean = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const day = 86400000;
const signals = [
  [
    "Canal preferido",
    /(?:prefiro|melhor|pode (?:me )?(?:chamar|mandar|enviar)|so (?:por|pelo|no)).{0,45}(?:whats|e-?mail|ligacao|telefone|instagram|mensagem|audio)/,
  ],
  [
    "Horário preferido",
    /(?:prefiro|melhor|pode (?:me )?(?:chamar|ligar)|so |depois|antes|apos).{0,45}(?:manha|tarde|noite|\d{1,2}\s*(?:h|:|horas))/,
  ],
  ["Preferência", /\b(prefiro|preferencia|gostaria que|dou prioridade)\b/],
  [
    "Interesse",
    /\b(quero|procuro|preciso|gostaria|tenho interesse|me interessa|quanto custa|orcamento)\b/,
  ],
  [
    "Objeção",
    /\b(caro|cara demais|sem verba|fora do (orcamento|meu alcance)|nao (?:consigo|posso|quero|tenho interesse)|achei alto|vou pensar|receio|duvida|medo|desconto)\b/,
  ],
] as const;
const refusal =
  /\b(pare de|nao me (ligue|mande|chame|contate)|nao quero (receber|mais mensagens)|remova meu|sair da lista|descadastr)/;
const cancellation =
  /\b(quero cancelar|vou cancelar|quero encerrar|nao vou renovar|nao quero renovar|vou sair|solicito (?:o )?cancelamento)\b/;
const dissatisfied =
  /\b(pessim[oa]|insatisfeit[oa]|decepcionad[oa]|nao resolveram|nao resolveu|sem retorno|reclamar|procon|absurdo)\b/;
const expansion =
  /\b(upgrade|ampliar|aumentar (?:meu |o )?plano|adicionar|contratar mais|plano maior|mais (?:licencas|usuarios|unidades|vagas))\b/;
const commitment =
  /\b(garanto|prometo|vamos (?:enviar|resolver|entregar|retornar)|vou (?:te |lhe |me )?(?:enviar|retornar|ligar|resolver|entregar|mandar|chamar)|te retorno|entregamos ate|fica pronto|sem custo|garantido|desconto de)\b/;
const negated = /\b(nao|nem|nunca|sem interesse em)\b.{0,24}$/;
function affirmative(text: string, pattern: RegExp) {
  const match = pattern.exec(text);
  return !!match && !negated.test(text.slice(0, match.index));
}
export function analyzeCustomer(h: History) {
  const turns = [...h.turns].sort(
    (a, b) => Date.parse(b.at) - Date.parse(a.at),
  );
  const inbound = turns.filter((t) => t.direction === "in");
  const recent = inbound.filter((t) => h.now - Date.parse(t.at) <= 90 * day);
  const facts = signals.flatMap(([label, match]) => {
    const evidence = inbound.find((t) =>
      label === "Interesse"
        ? affirmative(clean(t.text), match) &&
          !cancellation.test(clean(t.text)) &&
          !refusal.test(clean(t.text))
        : match.test(clean(t.text)),
    );
    return evidence
      ? [
          {
            label,
            evidence,
            confidence:
              evidence.transcribed || h.now - Date.parse(evidence.at) > 90 * day
                ? "Baixa"
                : "Média",
          },
        ]
      : [];
  });
  const audits: { label: string; evidence: Evidence; exercise: string }[] = [];
  const reasons: {
    label: string;
    evidence: Evidence;
    urgent: boolean;
    action: string;
  }[] = [];
  const add = (
    label: string,
    evidence: Evidence,
    urgent: boolean,
    action: string,
  ) => reasons.push({ label, evidence, urgent, action });
  const cancel = recent.find((t) => affirmative(clean(t.text), cancellation));
  const objection = inbound.find((t) => refusal.test(clean(t.text)));
  const complaint = recent.find((t) => dissatisfied.test(clean(t.text)));
  if (cancel)
    add(
      "Possível intenção de cancelar nos últimos 90 dias",
      cancel,
      true,
      "Confira se o pedido foi atendido e respeite a decisão do cliente.",
    );
  if (complaint) {
    add(
      "Insatisfação nos últimos 90 dias",
      complaint,
      false,
      "Verifique se houve solução antes de apresentar outra oferta.",
    );
    audits.push({
      label: "Sinal de insatisfação",
      evidence: complaint,
      exercise:
        "Simule uma resposta que reconheça o problema, confirme o impacto e combine a próxima atualização.",
    });
  }
  const review = h.reviews.find(
    (r) => !r.reviewed && r.score <= 2 && h.now - Date.parse(r.at) <= 90 * day,
  );
  if (review) {
    add(
      "Avaliação de até 2/5 sem revisão em 90 dias",
      review,
      true,
      "Revise a avaliação com a equipe e registre a solução.",
    );
    audits.push({
      label: "Avaliação baixa",
      evidence: review,
      exercise:
        "Compare a expectativa do cliente com a entrega e treine uma resposta que ofereça uma solução concreta.",
    });
  }
  const late = h.payments.filter((p) => p.state === "overdue");
  if (late[0])
    add(
      late.length + " cobrança(s) em atraso",
      late[0],
      late.length >= 2,
      "Confira a baixa no Financeiro antes de tratar a pendência.",
    );
  const renewal = h.contracts.find(
    (c) =>
      c.active &&
      c.ends >= h.today &&
      Date.parse(c.ends) - Date.parse(h.today) <= 30 * day,
  );
  if (renewal)
    add(
      "Contrato vence em até 30 dias",
      renewal,
      false,
      "Confira renovação, vigência e eventual aditivo.",
    );
  const answered = new Set<string>();
  const pending = new Set<string>();
  for (const t of turns) {
    if (!t.chat || !t.thread) continue;
    if (t.direction === "out") {
      answered.add(t.thread);
      continue;
    }
    if (
      answered.has(t.thread) ||
      pending.has(t.thread) ||
      h.now - Date.parse(t.at) < day
    )
      continue;
    if (
      !/[?]|\b(ajuda|urgente|aguardando|preciso|problema|aguardo)\b/.test(
        clean(t.text),
      )
    )
      continue;
    pending.add(t.thread);
    add(
      "Solicitação sem resposta registrada na conversa há 24 h ou mais",
      t,
      false,
      "Verifique se houve resposta em outro canal.",
    );
    audits.push({
      label: "Retorno a conferir",
      evidence: t,
      exercise:
        "Treine o encaminhamento com responsável, prazo e confirmação do recebimento.",
    });
  }
  const promises = turns.filter(
    (t) => t.direction === "out" && affirmative(clean(t.text), commitment),
  );
  for (const t of promises.slice(0, 8)) {
    audits.push({
      label: "Possível promessa",
      evidence: t,
      exercise: /desconto|custo/.test(clean(t.text))
        ? "Compare com a oferta aprovada. Reformule sem conceder condições fora da política."
        : "Confira prazo e entrega no histórico. Reescreva o compromisso indicando responsável, data e como confirmar a conclusão.",
    });
  }
  const established =
    h.contracts.some((c) => c.active) ||
    h.payments.some((p) => p.state === "received");
  const thin = inbound.length < 3 && !established && !h.reviews.length;
  const last = inbound[0];
  if (established && last && h.now - Date.parse(last.at) >= 60 * day && !h.next)
    add(
      "Sem mensagem recebida há pelo menos 60 dias e sem próximo compromisso",
      last,
      false,
      "Confira o ciclo de uso e o histórico antes de planejar um retorno.",
    );
  const level =
    reasons.some((r) => r.urgent) || reasons.length >= 2
      ? "Alto"
      : reasons.length
        ? "Atenção"
        : thin
          ? "Histórico insuficiente"
          : "Sem alerta";
  const more = recent.find((t) => affirmative(clean(t.text), expansion));
  const blocked = h.consent === false || !!objection;
  const declined = recent.find((t) =>
    /\b(nao (quero|preciso|tenho interesse|posso|consigo)|sem interesse|sem verba|fora do orcamento)\b/.test(
      clean(t.text),
    ),
  );

  const opportunity =
    established &&
    !blocked &&
    !reasons.length &&
    more &&
    (!declined || declined.at < more.at)
      ? more
      : null;
  return {
    facts,
    audits,
    reasons,
    level,
    thin,
    opportunity,
    blocked,
    refusal: objection,
    promises: promises.length,
  };
}
