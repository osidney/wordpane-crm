import type { SourceHit } from "./agent-retrieval";
const clean = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
export function cited(part: string, reply: string) {
  return [...clean(reply).matchAll(/["“]([^"”]+)["”]/g)].some(
    (m) => m[1]!.trim().length >= 10 && clean(part).includes(m[1]!.trim()),
  );
}
const fold = (s: string) => clean(s).normalize("NFD").replace(/\p{M}/gu, "");
function claims(text: string) {
  const values: string[] = [];
  const parts = fold(text).matchAll(
    /(\d{1,2}\/\d{1,2}\/\d{4})|((?:r\$\s*|brl\s*)?)(\d+(?:\.\d{3})*(?:,\d{1,2})?)(?:\s*(reais?\b|real\b|brl\b|%|dias?(?: uteis)?\b|horas?\b|semanas?\b|meses\b|mes\b))?/g,
  );
  for (const m of parts) {
    if (m[1]) values.push("date:" + m[1]);
    else if (!m[2] && m[4] && !/^(rea|brl)/.test(m[4]))
      values.push(m[4] + ":" + m[3]);
    else
      values.push("brl:" + Number(m[3]!.replaceAll(".", "").replace(",", ".")));
  }
  return values;
}
function supportedTerms(text: string, reply: string, facts: string) {
  const commercial =
    /r\$|brl\b|reais\b|preco|valor|entrega|proposta|oferta|prazo|custa|promo[cç]ao|desconto|pagamento|por mes|mensal|%/;
  if (/(?:us\$|€|£|\b(?:usd|eur|gbp)\b)/i.test(reply)) return false;
  if (!commercial.test(fold(text + " " + reply)) || !/\d/.test(reply))
    return true;
  const rows = facts
    .split("\n")
    .filter((l) => l.startsWith("- "))
    .map((line) => {
      const [name, price, ...terms] = line.slice(2).split(" · ");
      return {
        name: fold(name ?? "").replace(/^proposta /, ""),
        proposal: line.startsWith("- Proposta "),
        terms: [
          ...claims(price ?? ""),
          ...claims(terms.join(" ")).filter((t) => !t.startsWith("brl:")),
        ],
      };
    });
  const requested = claims(reply);
  if (!requested.length) return false;
  const describe = (s: string) =>
    " " +
    fold(s)
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim() +
    " ";
  const mentions = (s: string) =>
    rows.filter((r) => r.name && describe(s).includes(describe(r.name)));
  const names = new Set(
    [...mentions(text), ...mentions(reply)].map((r) => r.name),
  );
  if (names.size > 1) return false;
  const proposal = /\bproposta\b/.test(fold(text + " " + reply));
  const matched = rows.filter(
    (r) => (!names.size || names.has(r.name)) && proposal === r.proposal,
  );
  return (
    matched.length === 1 &&
    requested.every((v) => matched[0]!.terms.includes(v))
  );
}
export function unsupported(
  text: string,
  reply: string,
  hits: SourceHit[],
  facts: string,
) {
  if (!supportedTerms(text, reply, facts)) return true;
  return (
    /\b(manual|documento|regulamento|política|politica|contrato)\b/i.test(
      text,
    ) && !hits.some((h) => cited(h.part, reply))
  );
}
