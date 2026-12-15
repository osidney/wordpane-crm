import type { Agent } from "./agent-team";

const stop = new Set(
  "a ao aos as ate com como da das de do dos e em esse essa eu me minha meu na nas no nos o os ou para pela pelo por posso que qual quais quando quero saber se seu sua tem um uma voce voces".split(
    " ",
  ),
);
const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
    ?.filter((t) => !stop.has(t) && (t.length > 1 || /^\d$/.test(t))) ?? [];

// Prefer sentence boundaries, with overlap for tables or long unpunctuated text.
function chunks(body: string) {
  const parts: string[] = [];
  let start = 0;
  while (start < body.length) {
    const slice = body.slice(start, start + 800);
    if (start + slice.length === body.length) {
      parts.push(slice.trim());
      break;
    }
    const sentence = Math.max(slice.lastIndexOf("\n"), slice.lastIndexOf(". "));
    const end =
      sentence >= 480 ? sentence + 1 : Math.max(720, slice.lastIndexOf(" "));
    parts.push(slice.slice(0, end).trim());
    const next = sentence >= 480 ? end : end - 90;
    start += next;
  }
  return parts.filter(Boolean);
}

export type SearchSource = {
  id: string;
  name: string;
  version: number;
  body: string;
};
export type SourceHit = {
  id: string;
  source: string;
  version: number;
  chunk: number;
  part: string;
  matched: string[];
  semantic: string[];
};

// Sparse concept vectors. A concept is activated once even when several
// aliases occur together. No external models, new training or network access.
const concepts = [
  [
    "preço",
    "preco precos valor valores custo custos custa custam mensalidade tarifa tarifas investimento",
  ],
  [
    "pagamento",
    "pagamento pagamentos pagar pago paga pagam quitar quitacao pix boleto cartao",
  ],
  [
    "parcelamento",
    "parcelamento parcelas parcelar prestacoes prestacao parcelado dividir vezes",
  ],
  ["desconto", "desconto descontos abatimento cupom promocao oferta"],
  [
    "reembolso",
    "reembolso reembolsar estorno estornar ressarcimento ressarcir",
  ],
  [
    "cancelamento",
    "cancelamento cancelar encerrar encerramento desistir desistencia rescindir rescisao desassinar",
  ],
  ["devolução", "devolucao devolver devolvo devolvemos"],
  ["troca", "trocar troca trocas substituir substituicao"],
  ["garantia", "garantia garantias cobertura defeito defeitos"],
  [
    "entrega",
    "entrega entregas entregar entregam envio enviar envios frete postagem despacho despachar chega chegar",
  ],
  ["prazo", "prazo prazos demora demoram leva duracao"],
  [
    "renovação",
    "renovacao renovar renova renovado prorrogar prorroga prorrogacao",
  ],
  [
    "horário",
    "horario horarios expediente aberto aberta abrem abre fecha fecham funcionamento funcionam atendem horas",
  ],
  ["endereço", "endereco localizacao situado"],
  ["agendamento", "agendar agendamento marcar reservar reserva"],
  ["suporte", "suporte ajuda atendimento assistencia atendente"],
  [
    "contato",
    "contato contatos telefone telefonar ligar ligacao whatsapp email canal canais",
  ],
  ["fatura", "fatura faturas cobranca cobrancas boleto debito debitos"],
  ["nota fiscal", "nfe nf nfse"],
  [
    "plano",
    "plano planos assinatura assinaturas pacote pacotes contratar contratacao assinar",
  ],
  ["teste", "teste testar testes experimentar demonstracao demonstrar"],
  [
    "segurança",
    "seguranca seguro proteger protecao privacidade lgpd criptografia",
  ],
  ["senha", "senha senhas redefinir esqueci"],
  [
    "integração",
    "integrar integracao integracoes conectar conexao conexoes vincular sincronizar",
  ],
  [
    "compra",
    "comprar compra adquirir aquisicao pedido pedidos encomendar encomenda",
  ],
  ["estoque", "estoque disponibilidade disponivel disponiveis esgotado"],
  [
    "implantação",
    "implantacao implantar instalar instalacao ativar ativacao configurar configuracao",
  ],
  ["migração", "migracao migrar transferir transferencia importar importacao"],
  ["capacitação", "treinamento capacitacao curso aprender tutorial"],
] as const;
const vocabulary = new Map<string, Set<string>>();
for (const [label, aliases] of concepts) {
  for (const word of aliases.split(" ")) {
    if (stop.has(word)) continue;
    const set = vocabulary.get(word) ?? new Set<string>();
    set.add(label);
    vocabulary.set(word, set);
  }
}
// Phrases are evaluated with their prepositions to avoid interpreting isolated
// generic words such as "dinheiro" or "quanto" as intent.
const phrases: [RegExp, string][] = [
  [/\b(quanto sai|por quanto fica|quanto fica)\b/, "preço"],
  [
    /\b(dinheiro de volta|devolucao do dinheiro|recuperar meu dinheiro)\b/,
    "reembolso",
  ],
  [/\b(segunda via)\b/, "fatura"],
  [/\b(notas? fiscais|nota fiscal|documento fiscal)\b/, "nota fiscal"],
  [/\b(quanto tempo|dias uteis)\b/, "prazo"],
  [/\b(onde fica|onde voces estao|como chegar)\b/, "endereço"],
  [
    /\b(receber (o |a |meu |minha )?(pedido|encomenda|produto)|quando chega)\b/,
    "entrega",
  ],
  [/\b(falar com (alguem|uma pessoa))\b/, "suporte"],
  [/\b(parar de assinar)\b/, "cancelamento"],
];
function vector(text: string, words: string[]) {
  const v = new Set<string>();
  for (const word of words)
    for (const label of vocabulary.get(word) ?? []) v.add(label);
  const clean = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  for (const [pattern, label] of phrases) if (pattern.test(clean)) v.add(label);
  return v;
}
type Entry = {
  hit: Omit<SourceHit, "matched" | "semantic">;
  words: string;
  counts: Map<string, number>;
  concepts: Set<string>;
};
export function buildIndex(sources: SearchSource[]) {
  const seen = new Set<string>(),
    entries: Entry[] = [],
    postings = new Map<string, number[]>();
  function add(term: string, id: number) {
    const set = postings.get(term) ?? [];
    set.push(id);
    postings.set(term, set);
  }
  for (const doc of sources) {
    chunks(doc.body).forEach((part, i) => {
      if (seen.has(part)) return;
      seen.add(part);
      const tokens = normalize(part),
        counts = new Map<string, number>();
      for (const t of tokens) counts.set(t, 1 + (counts.get(t) ?? 0));
      const concepts = vector(part, tokens),
        id = entries.length;
      for (const key of counts.keys()) add(key, id);
      for (const key of concepts) add("#" + key, id);
      entries.push({
        hit: {
          id: doc.id,
          source: doc.name,
          version: doc.version,
          chunk: i + 1,
          part,
        },
        words: " " + tokens.join(" ") + " ",
        counts,
        concepts,
      });
    });
  }
  return { entries, postings };
}
export function ranked(
  index: ReturnType<typeof buildIndex>,
  query: string,
  semantic = true,
): SourceHit[] {
  const { entries, postings } = index;
  const text = query.slice(0, 4000),
    terms = [...new Set(normalize(text))].slice(0, 32);
  const queryConcepts = semantic ? vector(text, terms) : new Set<string>();
  const candidates = new Set<number>();
  for (const t of [...terms, ...Array.from(queryConcepts, (k) => "#" + k)])
    for (const n of postings.get(t) ?? []) candidates.add(n);
  return [...candidates]
    .map((n) => {
      const e = entries[n]!;
      const matched = terms.filter((t) => e.counts.has(t));
      const exact =
        terms.length > 1 && e.words.includes(" " + terms.join(" ") + " ");
      const wordsScore = matched.reduce(
        (sum, t) =>
          sum +
          Math.log(1 + entries.length / (postings.get(t)?.length ?? 1)) *
            Math.min(1.4, 1 + 0.1 * ((e.counts.get(t) ?? 1) - 1)),
        0,
      );
      const overlap = [...queryConcepts].filter((t) => e.concepts.has(t));
      const similarity =
        overlap.length /
        Math.sqrt(Math.max(1, queryConcepts.size * e.concepts.size));
      const added = overlap.filter(
        (label) => !matched.some((t) => vocabulary.get(t)?.has(label)),
      );
      return {
        result: { ...e.hit, matched, semantic: added },
        coverage: matched.length + added.length,
        score: wordsScore + (exact ? 2 : 0) + similarity * 2,
      };
    })
    .sort((a, b) => b.coverage - a.coverage || b.score - a.score)
    .slice(0, 8)
    .map((r) => r.result);
}

export function retrieveDocuments(agent: Agent, text: string) {
  return ranked(
    buildIndex(
      (agent.policy?.documents ?? []).map((d, i) => ({
        ...d,
        id: String(i),
        version: 1,
      })),
    ),
    text,
    false,
  ).map(({ source, part, matched }) => ({ source, part, matched }));
}
