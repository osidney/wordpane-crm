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

type Claim = {
  index: number;
  kind: "money" | "term" | "invalid";
  value: string;
};
function claims(s: string) {
  const result: Claim[] = [];
  const numbers =
    /(\d{1,2}\/\d{1,2}\/\d{4})|((?:r\$|brl\b)\s*)?(\d+(?:[.,]\d+)*)(?:\s*(reais?\b|real\b|brl\b|%|dias?(?: uteis)?\b|horas?\b|semanas?\b|meses\b|mes\b|anos?\b|x\b|parcelas?\b|vezes\b|posts?\b|publicacoes\b|videos?\b|visitas?\b|unidades?\b|usuarios?\b|licencas?\b|aulas?\b|sessoes\b|paginas?\b|artes?\b|produtos?\b|itens\b))?/g;
  for (const m of s.matchAll(numbers)) {
    const index = m.index;
    if (m[1]) {
      result.push({ index, kind: "term", value: "date:" + m[1] });
      continue;
    }
    const n = m[3]!;
    if (!m[2] && m[4] && !/^(rea|brl)/.test(m[4])) {
      result.push({ index, kind: "term", value: m[4] + ":" + n });
      continue;
    }
    if (
      !/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(n) ||
      /(?:[$]\s*[-−]\s*|[-−])$/.test(s.slice(0, index)) ||
      /^\s*(?:mil(?:hao|hoes)?|bilhao|bilhoes|k)\b/.test(
        s.slice(index + m[0].length),
      )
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
  return result;
}

const commercial =
  /r\$|brl\b|reais?\b|preco|valor|entrega|proposta|oferta|prazo|cust[ao]|quanto|promocao|desconto|pagamento|por mes|mensal|parcela|orcamento|%|\d[.,]\d{2}\b|\bpor\s+\d/;
const followUp =
  /^(?:e|o|a|os|as|de|do|da|quanto|que|qual|custa|fica|preco|valor|dele|dela|desse|dessa|este|esse|isso|mesmo|mesma|plano|pacote|servico|produto|investimento|prazo|mensal|por|favor|seria|sai|me|diga|informe|pode|informar|obrigado|certo|legal|ok)$/;
function continuation(question: string) {
  const tokens = words(question);
  return (
    tokens.length <= 14 &&
    tokens.every((t) => followUp.test(t[0])) &&
    /\b(?:quanto|custa|preco|valor|prazo|investimento)\b/.test(question)
  );
}
function personalOffer(question: string, answer: string) {
  // A request for a new quote or a follow-up invitation is not an existing proposal.
  const mentionsOffer = (s: string) =>
    /\bproposta\b/.test(
      s.replace(
        /\b(?:quer(?:o)?|gostaria|deseja|posso|podemos|pode|envie|mande|enviar|preparar|gerar|montar)\b[^.!?\n\d$]{0,55}\buma (?:nova )?proposta\b(?=[^.!?\n\d$]{0,70}(?:[.?!\n]|$))/g,
        "",
      ),
    );
  const withoutInvitation = answer.replace(
    /\b(?:posso|podemos|quer que eu|deseja que eu)\s+(?:te |lhe )?(?:enviar?|envie|preparar?|prepare|montar?|monte|mandar?|mande) a proposta\b(?=[^.!?\n\d$]{0,60}\?)/g,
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
    /\b(manual|documento|regulamento|política|politica|contrato)\b/i.test(
      text,
    ) &&
    !hits.some((h) => cited(h.part, reply))
  )
    return block("document");
  const question = fold(text);
  // Only a URL already matched by shopChoice can be excluded from numeric checks.
  const answer = fold(shopLink ? reply.replace(shopLink.url, "") : reply);
  if (/(?:us\$|€|£|\b(?:usd|eur|gbp)\b)/i.test(answer))
    return block("currency");
  if (!/\d/.test(answer)) return base;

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
    !(named.length && /(?:[:=]| - )\s*\d/.test(answer))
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
  const requested = claims(characters.join(""));
  if (!requested.length) return base;
  if (!rows.length) return block(proposal ? "proposal" : "no_catalog");
  if (requested.some((c) => c.kind === "invalid")) return block("price");
  let ask = find(question);
  if ([...ask, ...named].some((m) => !m.candidates.length))
    return block(proposal ? "proposal" : "unrecognized");
  if (!ask.length && history && !proposal && continuation(question)) {
    // An elliptical follow-up may inherit a recent name, never an old price.
    for (const recent of history.slice(-4).reverse()) {
      const previous = find(fold(recent));
      if (!previous.length) continue;
      if (
        previous.some((m) => m.candidates.length !== 1) ||
        new Set(previous.map((m) => m.candidates[0])).size !== 1
      )
        return clarify();
      ask = previous;
      break;
    }
  }
  const verified = new Set<CommercialItem>();
  const verify = (item: CommercialItem, group: Claim[]): Reason | undefined => {
    if (ask.length && !ask.some((m) => m.candidates.includes(item)))
      return "unrecognized";
    if (shopLink && (item.kind !== "shop" || shopLink.id !== item.id))
      return "product";
    if (group.filter((c) => c.kind === "money").length > 1) return "price";
    const terms = claims(fold(item.terms)).filter((t) => t.kind === "term");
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
