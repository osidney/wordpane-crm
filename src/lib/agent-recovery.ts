import {
  assessEvidence,
  asksAboutDocument,
  catalogSelection,
  legacyCatalogQuestion,
  type CommercialEvidence,
  type CommercialItem,
} from "./agent-evidence";
import type { Output } from "./agent-team";

type Input = Parameters<typeof assessEvidence>[0];
type Recovery = {
  resolution: "catalog_price" | "clarification" | "review";
  result: Output;
};

const generalPrice = /^(?:e\s+)?(?:(?:qual (?:é )?o |quais (?:são )?os |os? )?(?:preços?|valor|valores|investimento)|quanto (?:custam?|é|fica|sai))(?: (?:dos (?:dois|pacotes|planos)|de cada um))?[?.!]*$/iu;
const questions = {
  other: "Pode me contar um pouco mais sobre o que você precisa?",
  proposal: "Qual proposta você quer consultar?",
  product: "Qual é o produto e a variação que você procura?",
  condition: "Qual condição você gostaria de confirmar?",
  unavailable: "Não consegui confirmar o valor. Qual item e condição você deseja consultar?",
  item: "Qual serviço ou pacote te interessa?",
  short: "Pode detalhar o que deseja consultar?",
  alternative: "Qual é a sua principal dúvida agora?",
};
const choice = "Você quer saber o valor de ";

export function repeatedClarification(reply: string, previous?: string) {
  const text = reply.trim();
  return text === previous?.trim() && (Object.values(questions).includes(text) || text.startsWith(choice));
}

const safeName = (name: string) => /^[\p{L}\p{N}][\p{L}\p{M}\p{N} &()+-]*$/u.test(name);

// Reconstrua apenas dados do cadastro atual, sem aproveitar o texto, a ordem
// dos preços ou as ações do rascunho rejeitado.
function priceLines(input: Input, items: CommercialItem[], limit: number) {
  if (!items.length || items.length > 4 || items.some(item =>
    !item.cents || item.cents < 0 || !Number.isSafeInteger(item.cents) || !safeName(item.name))) return;
  const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  const lines = items.map(item => item.name + " custa " + money.format(item.cents! / 100) + ".");
  const reply = (items.length > 1 ? "Preços de tabela\n" : "") + lines.join("\n");
  if (reply.length > limit) return;
  const checked = assessEvidence({ ...input, reply });
  if (checked.outcome === "verified" && checked.matched.length === items.length &&
      items.every((item, i) => checked.matched[i] === item.name)) return reply;
}

function catalogReply(input: Input, limit: number) {
  if (input.catalog !== "loaded" || input.shopLink != null) return;
  const normalize = (s: string) => s.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
  const subject = normalize(input.text).match(
    /^(?:por favor,? )?(?:quanto (?:custa|é|fica)|(?:qual (?:é )?o )?(?:preço|preco|valor) (?:de|d[oa])) (?:[oa] )?(.+?)[?.!]*$/u,
  )?.[1];
  if (!subject) return;
  const byName = (name: string) => input.entries.filter(item =>
    item.kind === "catalog" && normalize(item.name) === name);
  let matches = byName(subject);
  if (!matches.length && subject.startsWith("pacote ")) matches = byName(subject.slice(7));
  if (matches.length === 1) return priceLines(input, matches, limit);
}

export function recoverCommercial(
  input: Input,
  evidence: CommercialEvidence,
  limit = 2000,
  previousReply?: string,
): Recovery {
  // Nothing from an unverified draft may be sent, executed or passed to another agent.
  const original = input.text;
  if (evidence.reason === "document" || asksAboutDocument(original)) {
    return {
      resolution: "review",
      result: {
        action: "human", detail: "Confirmar informação do documento",
        summary: "A resposta exige conferência documental pela equipe.",
        reply: "A equipe precisa conferir essa informação.",
      },
    };
  }
  const general = generalPrice.test(original.trim());
  const canCompare = general && evidence.reason === "ambiguous" &&
    input.catalog === "loaded" && input.shopLink == null;
  const context = canCompare && input.history?.slice(-4).reverse().find(line => !generalPrice.test(line.trim()));
  const options = context ? catalogSelection(input.entries, context) : [];
  const namedRequest = evidence.reason === "price" || evidence.reason === "condition" ||
    (!general && evidence.reason === "ambiguous" && legacyCatalogQuestion(input.reply));
  const reply = namedRequest
    ? catalogReply(input, limit)
    : options.length > 1
      ? priceLines(input, options, limit)
      : undefined;
  if (reply) return {
    resolution: "catalog_price",
    result: {
      action: "none", detail: "", reply,
      summary: "Preço de tabela conferido no catálogo. Outras condições foram omitidas.",
    },
  };
  const commercialQuestion = /\b(pre[cç]os?|valores?|valor|quant[oa]s?|cust[oa]|parcelas?|descontos?|produto|servi[cç]o|plano|pacote|prazos?|propostas?|pagamento|mensalidade|investimento)\b|R\$/i.test(original);
  const names = canCompare && !context
    ? input.entries.filter(item => item.kind === "catalog").map(item => item.name)
    : [];
  const canList = names.length > 1 && names.length <= 4 &&
    names.every(name => safeName(name) && !/\d/.test(name)) &&
    new Set(names.map(name => name.toLowerCase())).size === names.length;
  function clarification() {
    if (!commercialQuestion) return questions.other;
    switch (evidence.reason) {
      case "proposal": return questions.proposal;
      case "product": return questions.product;
      case "condition": return questions.condition;
      case "no_catalog":
      case "currency": return questions.unavailable;
      default: return canList ? choice + names.join(" ou ") + "?" : questions.item;
    }
  }
  const ask = clarification();
  const question = ask.length <= limit ? ask : questions.short;
  return {
    resolution: "clarification",
    result: {
      action: "none", detail: "",
      reply: repeatedClarification(question, previousReply) ? questions.alternative : question,
      summary: "Aguardando esclarecimento. Nenhuma condição comercial confirmada.",
    },
  };
}
