import type { SourceHit } from "./agent-retrieval";

const clean = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
export function cited(part: string, reply: string) {
  return [...clean(reply).matchAll(/["“]([^"”]+)["”]/g)].some(
    (m) => m[1]!.trim().length >= 10 && clean(part).includes(m[1]!.trim()),
  );
}

export type CommercialItem = {
  kind: "catalog" | "proposal" | "shop";
  id: string;
  name: string;
  cents: number | null;
  terms: string;
};
export type CommercialEvidence = {
  catalog: "forbidden" | "disabled" | "empty" | "loaded";
  items: number;
  offers: number;
  products: number;
  matched: string[];
  resolution?: "catalog_price" | "clarification" | "review";
  outcome: "available" | "verified" | "clarify" | "blocked";
  reason?:
    | "no_catalog"
    | "ambiguous"
    | "price"
    | "condition"
    | "proposal"
    | "currency"
    | "document"
    | "product"
    | "unrecognized";
};
type Reason = NonNullable<CommercialEvidence["reason"]>;
const fold = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
const words = (s: string) => [...s.matchAll(/[\p{L}\p{N}]+/gu)];
// Uma pergunta automática de versões anteriores pode voltar na saída do modelo.
// Só removemos a frase do CRM, nunca perguntas livres sobre um produto.
export function legacyCatalogQuestion(text: string) {
  return /^qual e o nome completo do produto ou servico que voce quer consultar[?.!]*$/.test(
    fold(clean(text)),
  );
}

type Mention = { start: number; end: number; candidates: CommercialItem[] };

// Work only with records returned by the authorized query. Text in descriptions,
// the prompt or the transcript cannot introduce catalog entries or unit prices.
function itemFinder(rows: CommercialItem[]) {
  const patterns = rows
    .map((item) => ({ item, tokens: words(fold(item.name)).map((m) => m[0]) }))
    .filter((p) => p.tokens.some((t) => /\p{L}/u.test(t)))
    .sort((a, b) => b.tokens.length - a.tokens.length);
  return (s: string) => {
    const tokens = words(s);
    const result: Mention[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const start = tokens[i]!.index;
      const candidates: CommercialItem[] = [];
      let size = 0;
      for (const p of patterns) {
        if (p.tokens.length < size) break;
        if (!p.tokens.every((t, j) => tokens[i + j]?.[0] === t)) continue;
        const last = tokens[i + p.tokens.length - 1]!;
        const end = last.index + last[0].length;
        if (/[$\n]/.test(s.slice(start, end))) continue;
        if (
          /^\d/.test(last[0]) &&
          /^(?:[.,]\d|\s*(?:reais?|brl|%))/.test(s.slice(end))
        )
          continue;
        size = p.tokens.length;
        candidates.push(p.item);
      }
      if (size) {
        i += size - 1;
        result.push({
          start,
          end: tokens[i]!.index + tokens[i]![0].length,
          candidates,
        });
      }
    }
    return result;
  };
}

function recentMentions(history: string[], find: ReturnType<typeof itemFinder>) {
  for (const message of history.slice(-4).reverse()) {
    const mentions = find(fold(message));
    if (mentions.length) return mentions;
  }
  return [];
}

// Para recuperar os preços usamos somente a apresentação imediatamente
// anterior. Não procurar um pacote antigo quando o cliente mudou de assunto.
export function catalogSelection(entries: CommercialItem[], message: string) {
  const topic = fold(message);
  if (asksAboutDocument(message) || /\b(?:proposta|meu|minha|desconto|parcelas?|oferta|promocao|orcamento|negociad[oa]|especial|vencid[oa]|anterior|antig[oa]|nao|indisponive(?:l|is)|esgotad[oa]s?|descontinuad[oa]s?)\b|%|https?:/u.test(topic))
    return [];
  const mentions = itemFinder(entries)(topic);
  if (mentions.some((m) => m.candidates.length !== 1 || m.candidates[0]!.kind !== "catalog"))
    return [];
  const items = [...new Set(mentions.map((m) => m.candidates[0]!))];
  // Uma segunda opção pode ter saído do catálogo desde a apresentação.
  if (items.length === 1 && /\bou\b/.test(topic)) return [];
  return items;
}

type Claim = {
  index: number;
  kind: "money" | "term" | "invalid";
  value: string;
};
export function meetingInvitation(text: string) {
  const context = fold(text);
  return (
    /\b(?:reuniao|bate[- ]papo|conversar(?:mos)?|conversa|agendar|marcar|horario|demonstracao|chamada|ligacao|call|podemos falar|pode ser as)\b/.test(
      context,
    ) &&
    /\b(?:topa|que tal|quer|gostaria|aceita|podemos|posso|pode|vamos|tem|tenho|temos|disponivel|marcar|agendar|agendamos|convido)\b/.test(
      context,
    )
  );
}

// Só dispensamos o dado de agenda ou diagnóstico. Um preço ou uma condição
// na mesma frase continua sujeito à conferência no item correspondente.
function conversationalNumber(
  s: string,
  start: number,
  end: number,
  key: string,
) {
  const before = s
    .slice(Math.max(0, start - 120), start)
    .split(/[.!?;\n]|,\s*(?=(?:topa|podemos|posso|vamos|quer|gostaria)\b)/)
    .at(-1)!;
  const after = s.slice(end, end + 100).match(/^[^.!?;\n]*[.!?]?/)![0];
  const context = before + " " + after;
  if (
    /\b(?:prazo|entreg\w*|fidelidade|vigencia|valid[ao]|garant\w*|desconto|venc\w*|pagamento|pagar|parcela\w*|cobr\w*|inclu\w*|contrato|oferta|promocao|reembolso|cancelamento|assinatura)\b/.test(
      context,
    )
  )
    return false;

  // “Vocês retomam o contato em 24 horas?” descreve a rotina do lead.
  if (
    after.endsWith("?") &&
    /\b(?:voce|voces|vcs|sua equipe|seu time)\b/.test(before) &&
    /\b(?:costumam?|conseguem?|respondem?|tentam?|retomam?|levam?|demoram?|retornam?|usam?|utilizam?|recebem?|publicam?)\b/.test(
      before,
    ) &&
    !/\b(?:vamos|podemos|nos|a gente|nossa|eu|promet\w*)\b/.test(context)
  )
    return true;

  // Exige contexto de convite para evitar ignorar condições como
  // “O plano inclui uma reunião de 30 minutos por mês”.
  return (
    /^(?:date|time|minutos|horas?)$/.test(key) &&
    meetingInvitation(context) &&
    !/\b(?:por mes|por semana|mensais|mensal|respondere\w*|retornare\w*|fechar|envi\w*)\b/.test(
      after,
    )
  );
}

// Reconheça também “um canal” e “dois canais” sem deslocar os índices
// de produto usados para conferir cada item nas comparações.
const quantities: Record<string, string> = {
  um: "1",
  dois: "2",
  tres: "3",
  quatro: "4",
  cinco: "5",
  seis: "6",
  sete: "7",
  oito: "8",
  nove: "9",
  dez: "10",
  onze: "11",
  doze: "12",
};
const wordCount =
  /\b(?:um|dois|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)(?=\s+(?:canal|canais|posts?|postagem|postagens)\b)/;
const free = /\b(?:gratis|gratuit[oa]s?|sem custo|custo zero)\b/;
const unitPattern =
  /^\s*(?:(?:reais|real|brl|dias?(?: uteis)?|horas?|h|mins?|minutos?|semanas?|meses|mes|anos?|x|parcelas?|vezes|posts?|postagem|postagens|publicacoes|canal|canais|videos?|visitas?|unidades?|usuarios?|licencas?|aulas?|sessoes|paginas?|artes?|produtos?|itens|por cento)\b|%)/;
const unitAlias: Record<string, string> = {
  h: "horas",
  min: "minutos",
  mins: "minutos",
  minuto: "minutos",
  "por cento": "%",
  postagem: "post",
  postagens: "posts",
};
function claims(text: string, reply = false) {
  const s = text.replace(new RegExp(wordCount, "g"), (word) =>
    quantities[word]!.padStart(word.length),
  );
  const result: Claim[] = [];
  const numbers =
    /((?:r\$|brl\b)\s*)?(\d{1,2}\/\d{1,2}\/\d{4}\b|(?:0[1-9]|[12]\d|3[01])\/(?:0[1-9]|1[0-2])\b|(?:[01]?\d|2[0-3])[:h][0-5]\d\b|\d+(?:[.,]\d+)*)/g;
  for (const m of s.matchAll(numbers)) {
    const index = m.index;
    const n = m[2]!;
    const end = index + m[0].length;
    const suffix = s.slice(end);
    const unitText = unitPattern.exec(suffix)?.[0] ?? "";
    const unit = unitText.trim();
    const before = s.slice(Math.max(0, index - 50), index);
    // Não contabilize identificadores como preços nem permita que uma unidade
    // oculte moeda, sinal ou multiplicador (ex.: "R$ 30 min", "300 mil").
    if (
      /(?:[$#]|\bbrl|\b(?:vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cento) e|\b(?:id|codigo|protocolo|referencia|cupom)\s*(?:[:=]|e\b)?)[\s*_]*$|(?:[$]|\bbrl)\s*[-−]\s*$|[-−]$/.test(
        before,
      ) ||
      (!m[1] && /\w$/.test(before)) ||
      (!unit && /^\w/.test(suffix)) ||
      /^\s*(?:mil(?:hao|hoes)?|bilhao|bilhoes|k)\b/.test(suffix)
    ) {
      result.push({ index, kind: "invalid", value: n });
      continue;
    }
    const date = n.includes("/");
    const clock = /[:h]/.test(n);
    if (date || clock || (unit && !/^(rea|brl)/.test(unit))) {
      if (
        m[1] ||
        ((date || clock) && unit) ||
        /^\s*(?:reais|real|brl)\b/.test(suffix.slice(unitText.length))
      ) {
        result.push({ index, kind: "invalid", value: n });
        continue;
      }
      const key = date ? "date" : clock ? "time" : (unitAlias[unit] ?? unit);
      if (
        reply &&
        /^(?:date|time|minutos|horas?|dias?|canal|canais|posts?)$/.test(key) &&
        !/[.,]/.test(n) &&
        conversationalNumber(s, index, end, key)
      )
        continue;
      // O mesmo número não serve como comprovação de condições distintas
      // (p. ex., 6 meses de fidelidade e 6 meses de desconto).
      const following = suffix.slice(unitText.length);
      const condition =
        /\b(?:desconto|promocao)(?:\s+(?:por|de|durante|nos|em|por ate))?\s*$/.test(
          before,
        ) || /^\s*(?:de\s+)?(?:desconto|promocao|off)\b/.test(following)
          ? "discount:"
          : /\b(?:fidelidade(?: minima)?|permanencia minima|periodo minimo)(?:\s+(?:de|por))?[\s"“”*:]*$/.test(
                before,
              ) || /^\s*(?:de\s+)?fidelidade\b/.test(following)
            ? "commitment:"
            : "";
      result.push({
        index,
        kind: "term",
        value: condition + key + ":" + n,
      });
      continue;
    }
    if (
      /\b(?:entrada|sinal|parcelas?|desconto|taxa)\s*(?:de|:|e)?\s*$/.test(
        before,
      ) ||
      /^\s*de (?:entrada|sinal|desconto|taxa)\b/.test(suffix) ||
      !/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(n)
    ) {
      result.push({ index, kind: "invalid", value: n });
      continue;
    }
    const [whole, fraction = ""] = n.replaceAll(".", "").split(",");
    result.push({
      index,
      kind: "money",
      value: String(Number(whole + fraction.padEnd(2, "0"))),
    });
  }
  if (reply) {
    for (const m of s.matchAll(new RegExp(free, "g")))
      result.push({ index: m.index, kind: "money", value: "0" });
    result.sort((a, b) => a.index - b.index);
  }
  return result;
}

const commercial =
  /r\$|brl\b|\b(?:reais|real)\b|preco|valor|entreg\w*|proposta|oferta|prazo|cust[ao]|quanto|promocao|desconto|pagamento|por mes|mensal|parcela|orcamento|fidelidade|investimento|inclui|%|\d[.,]\d{2}\b|\bpor\s+\d/;
const followUp =
  /^(?:e|o|a|os|as|de|do|da|quanto|que|qual|custa|fica|preco|valor|dele|dela|desse|dessa|este|esse|isso|mesmo|mesma|plano|pacote|servico|produto|investimento|prazo|mensal|por|favor|seria|sai|me|diga|informe|pode|informar|obrigado|certo|legal|ok)$/;
// Remova apenas a ressalva inicial. O restante ainda precisa identificar
// uma pergunta de preço, sem descartar possíveis mudanças de assunto.
export function withoutPricePreface(text: string) {
  return text.trim().replace(/^depende[\s.,!?…:–—-]+/iu, "");
}
export function generalPriceQuestion(text: string) {
  return /^(?:e )?(?:(?:qual (?:e )?o |quais (?:sao )?os |os? )?(?:precos?|valor|valores|investimento)|quanto (?:custam?|e|fica|sai))(?: (?:dos (?:dois|pacotes|planos)|de cada um))?[?.!]*$/.test(
    fold(clean(withoutPricePreface(text))),
  );
}
function continuation(question: string) {
  if (generalPriceQuestion(question)) return true;
  const tokens = words(question);
  return (
    tokens.length <= 14 &&
    tokens.every((t) => followUp.test(t[0])) &&
    /\b(?:quanto|custa|preco|valor|prazo|investimento)\b/.test(question)
  );
}
function personalOffer(question: string, answer: string) {
  if (
    /\b(?:minha|sua|nossa|essa|aquela) proposta\b|\bproposta (?:vigente|anterior|existente|atual|aprovada|enviada|assinada|aceita|em aberto)\b/.test(
      question + " " + answer,
    )
  )
    return true;
  // A request for a new quote or a follow-up invitation is not an existing proposal.
  const mentionsOffer = (s: string) =>
    /\bproposta\b/.test(
      s.replace(
        /\b(?:quer(?:o)?|gostaria|deseja|posso|podemos|pode|envie|mande|enviar|preparar|gerar|montar)\b[^.!?\n\d$]{0,55}\buma (?:nova )?proposta\b(?=[^.!?\n\d$]{0,70}(?:[.?!\n]|$))/g,
        "",
      ),
    );
  const withoutInvitation = answer.replace(
    /\b(?:posso|podemos|quer que eu|deseja que eu)\s+(?:te |lhe )?(?:enviar?|envie|preparar?|prepare|montar?|monte|mandar?|mande|ajudar com(?= a proposta\s*\?)) a proposta\b(?=[^.!?\n\d$]{0,60}\?)/g,
    "",
  );
  return mentionsOffer(question) || mentionsOffer(withoutInvitation);
}

type SourceContext = {
  catalog: CommercialEvidence["catalog"];
  entries: CommercialItem[];
};
type Check = SourceContext & {
  text: string;
  reply: string;
  hits: SourceHit[];
  history?: string[];
  shopLink?: { id: string; url: string } | false | null;
};

export function asksAboutDocument(text: string) {
  // “Como contrato?” e “cadastro manual” não são pedidos de citação.
  // Preserve uma eventual referência ao documento no restante da mensagem.
  const topic = fold(text)
    .replace(/\b(?:como(?: eu)?|eu|se eu|quando eu) contrato\b/g, " ")
    .replace(/\b(?:cadastro|processo|preenchimento|atendimento|pagamento|envio|controle|trabalho) (?:e |sera |seria )?manual\b/g, " ");
  return /\b(?:manual|documento|regulamento|politica|contrato)\b/.test(topic);
}

export function assessEvidence(input: Check): CommercialEvidence {
  const { catalog, entries, text, reply, hits, history, shopLink } = input;
  const base: CommercialEvidence = {
    catalog,
    items: entries.filter((r) => r.kind === "catalog").length,
    offers: entries.filter((r) => r.kind === "proposal").length,
    products: entries.filter((r) => r.kind === "shop").length,
    matched: [],
    outcome: "available",
  };
  const block = (reason: Reason): CommercialEvidence => ({
    ...base,
    outcome: "blocked",
    reason,
  });
  const clarify = (): CommercialEvidence => ({
    ...base,
    outcome: "clarify",
    reason: "ambiguous",
  });
  if (shopLink === false) return block("product");
  if (
    asksAboutDocument(text) &&
    !hits.some((h) => cited(h.part, reply))
  )
    return block("document");
  const question = fold(text);
  // Only a URL already matched by shopChoice can be excluded from numeric checks.
  const answer = fold(shopLink ? reply.replace(shopLink.url, "") : reply);
  if (
    /(?:us\$|€|£|\b(?:usd|eur|gbp|dolares?|dolar|euros?|libras?)\b)/i.test(
      answer,
    )
  )
    return block("currency");
  if (
    legacyCatalogQuestion(reply) ||
    (generalPriceQuestion(question) &&
      /^qual condicao voce gostaria de confirmar[?.!]*$/.test(clean(answer)))
  )
    return clarify();
  if (!/\d/.test(answer) && !free.test(answer) && !wordCount.test(answer))
    return base;

  const proposal = personalOffer(question, answer);
  const rows = entries.filter((r) => (r.kind === "proposal") === proposal);
  // Resolve names before filtering by source. A question about one item must
  // never pick up a personal proposal for another item, even at the same price.
  const findAll = itemFinder(entries);
  const find = (s: string) =>
    findAll(s).map((m) => ({
      ...m,
      candidates: m.candidates.filter((item) => rows.includes(item)),
    }));
  const named = find(answer);
  if (
    !commercial.test(question + " " + answer) &&
    !named.length &&
    !free.test(answer)
  )
    return base;
  const characters = answer.split("");
  for (const { start, end } of named) {
    // Ignore digits in exact product names and ordered list markers before names.
    const marker = answer
      .slice(0, start)
      .match(/(?:^|\n)[ \t]*\d{1,2}[.)][ \t]+(?:\*{1,2})?$/);
    characters.fill(" ", marker?.index ?? start, end);
  }
  const requested = claims(characters.join(""), true);
  if (!requested.length) return base;
  if (!rows.length) return block(proposal ? "proposal" : "no_catalog");
  if (requested.some((c) => c.kind === "invalid")) return block("price");
  let ask = find(question);
  if ([...ask, ...named].some((m) => !m.candidates.length))
    return block(proposal ? "proposal" : "unrecognized");
  let comparingRecent = false;
  if (!ask.length && history && !proposal && continuation(question)) {
    // An elliptical follow-up may inherit a recent name, never an old price.
    ask = recentMentions(history, find);
    if (ask.some((m) => m.candidates.length !== 1)) return clarify();
    const subjects = new Set(ask.map((m) => m.candidates[0]!));
    if (subjects.size > 1) {
      // A comparação precisa identificar todas as opções da conversa, uma
      // vez cada. Um valor avulso nunca escolhe um pacote pelo cliente.
      const compared = new Set(named.map((m) => m.candidates[0]));
      if (catalog !== "loaded" || named.length !== subjects.size ||
          [...subjects].some(item => item.kind !== "catalog" || !compared.has(item)))
        return clarify();
      comparingRecent = true;
    }
  }
  const verified = new Set<CommercialItem>();
  const verify = (item: CommercialItem, group: Claim[]): Reason | undefined => {
    if (ask.length && !ask.some((m) => m.candidates.includes(item)))
      return "unrecognized";
    if (shopLink && (item.kind !== "shop" || shopLink.id !== item.id))
      return "product";
    if (group.filter((c) => c.kind === "money").length > 1) return "price";
    // Um nome como “Suporte em Dois Canais” também pode declarar o limite.
    // Preços, prazos e descontos continuam restritos às respectivas fontes.
    const terms = [
      ...claims(fold(item.terms)).filter((t) => t.kind === "term"),
      ...claims(fold(item.name)).filter(
        (t) => t.kind === "term" && /^(?:canal|canais|posts?):/.test(t.value),
      ),
    ];
    for (const c of group) {
      if (c.kind === "money") {
        if (
          item.cents == null ||
          !Number.isSafeInteger(item.cents) ||
          String(item.cents) !== c.value
        )
          return "price";
      } else if (!terms.some((t) => t.value === c.value)) return "condition";
    }
    verified.add(item);
  };
  if (named.length > 1) {
    // Comparisons must contain explicit name → claims pairs, in local order.
    if (requested[0]!.index < named[0]!.start) return clarify();
    for (const [i, span] of named.entries()) {
      const end = named[i + 1]?.start ?? answer.length;
      const group = requested.filter(
        (c) => c.index >= span.end && c.index < end,
      );
      if (!group.length || span.candidates.length !== 1) return clarify();
      if (comparingRecent && !group.some((c) => c.kind === "money")) return clarify();
      const error = verify(span.candidates[0]!, group);
      if (error) return block(error);
    }
  } else {
    const context = named.length ? named : ask;
    const candidates = new Set(
      context.length ? context.flatMap((m) => m.candidates) : rows,
    );
    if (candidates.size !== 1) {
      if (
        requested.some(
          (c) =>
            c.kind === "money" &&
            ![...candidates].some((item) => String(item.cents) === c.value),
        )
      )
        return block("price");
      return clarify();
    }
    const error = verify([...candidates][0]!, requested);
    if (error) return block(error);
  }
  return {
    ...base,
    matched: [...verified].map((item) => item.name),
    outcome: "verified",
  };
}
