import type { SourceHit } from "./agent-retrieval";
const clean = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
export function cited(part: string, reply: string) {
  return [...clean(reply).matchAll(/["“]([^"”]+)["”]/g)].some(
    (m) => m[1]!.trim().length >= 10 && clean(part).includes(m[1]!.trim()),
  );
}
function claims(text: string) {
  return (
    clean(text)
      .match(
        /(?:r\$\s*\d[\d.]*(?:,\d{1,2})?|\d+(?:,\d+)?\s*(?:reais\b|%|dias?\b|horas?\b|semanas?\b|meses\b|mês\b)|\d{2}\/\d{2}\/\d{4})/g,
      )
      ?.map((s) =>
        s
          .replace(/r\$\s*/, "")
          .replace(/ reais$/, "")
          .replace(/,00$/, ""),
      ) ?? []
  );
}
export function unsupported(
  text: string,
  reply: string,
  hits: SourceHit[],
  facts: string,
) {
  const live = claims(facts);
  const commercial =
    /preço|valor|entrega|proposta|oferta|prazo|custa|promoção|desconto|pagamento/i.test(
      text + " " + reply,
    );
  if (
    claims(reply).some(
      (v) => (commercial || /^[\d.,]+%?$/.test(v)) && !live.includes(v),
    )
  )
    return true;
  return (
    /\b(manual|documento|regulamento|política|politica|contrato)\b/i.test(
      text,
    ) && !hits.some((h) => cited(h.part, reply))
  );
}
