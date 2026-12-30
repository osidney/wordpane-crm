import { assessEvidence, asksAboutDocument, type CommercialEvidence } from "./agent-evidence";
import type { Output } from "./agent-team";

type Input = Parameters<typeof assessEvidence>[0];
type Recovery = {
  resolution: "catalog_price" | "clarification" | "review";
  result: Output;
};

// Only an explicit request for one named list price can be reconstructed.
// Never pick an item from the rejected draft or from a partial match.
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
  const [item] = matches;
  if (!item || matches.length !== 1 || !item.cents || item.cents < 0 ||
      !Number.isSafeInteger(item.cents) ||
      !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} &()+-]*$/u.test(item.name)) return;
  const amount = (item.cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const reply = item.name + " custa " + amount + ".";
  if (reply.length > limit) return;
  const checked = assessEvidence({ ...input, reply });
  if (checked.outcome === "verified" && checked.matched.length === 1 &&
      checked.matched[0] === item.name) return reply;
}

export function recoverCommercial(
  input: Input,
  evidence: CommercialEvidence,
  limit = 2000,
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
  const reply = evidence.reason === "price" || evidence.reason === "condition"
    ? catalogReply(input, limit)
    : undefined;
  if (reply) return {
    resolution: "catalog_price",
    result: {
      action: "none", detail: "", reply,
      summary: "Preço de tabela conferido no catálogo. Outras condições foram omitidas.",
    },
  };
  const commercialQuestion = /\b(pre[cç]os?|valores?|valor|quant[oa]s?|cust[oa]|parcelas?|descontos?|produto|servi[cç]o|plano|pacote|prazos?|propostas?|pagamento|mensalidade|investimento)\b|R\$/i.test(original);
  const ask = !commercialQuestion && evidence.outcome !== "clarify"
    ? "Pode me contar um pouco mais sobre o que você precisa?"
    : evidence.reason === "proposal"
    ? "Qual proposta você quer consultar?"
    : evidence.reason === "product"
      ? "Qual é o produto e a variação que você procura?"
      : evidence.reason === "condition"
        ? "Qual condição você gostaria de confirmar?"
        : evidence.reason === "no_catalog" || evidence.reason === "currency"
          ? "Não consegui confirmar o valor. Qual item e condição você deseja consultar?"
          : "Qual é o nome completo do produto ou serviço que você quer consultar?";
  return {
    resolution: "clarification",
    result: {
      action: "none", detail: "",
      reply: ask.length <= limit ? ask : "Pode detalhar o que deseja consultar?",
      summary: "Aguardando esclarecimento. Nenhuma condição comercial confirmada.",
    },
  };
}
