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

export function retrieveDocuments(agent: Agent, text: string) {
  const terms = [...new Set(normalize(text.slice(0, 4000)))].slice(0, 32);
  if (!terms.length) return [];
  const seen = new Set<string>(),
    frequency = new Map<string, number>();
  const candidates = (agent.policy?.documents ?? []).flatMap((doc) =>
    chunks(doc.body).flatMap((part) => {
      if (seen.has(part)) return [];
      seen.add(part);
      const words = normalize(part);
      const counts = new Map<string, number>();
      for (const w of words) counts.set(w, (counts.get(w) ?? 0) + 1);
      const matched = terms.filter((t) => counts.has(t));
      if (!matched.length) return [];
      for (const t of matched) frequency.set(t, (frequency.get(t) ?? 0) + 1);
      const exact =
        terms.length > 1 &&
        (" " + words.join(" ") + " ").includes(" " + terms.join(" ") + " ");
      return [{ source: doc.name, part, matched, counts, exact }];
    }),
  );
  return candidates
    .map(({ source, part, matched, counts, exact }) => {
      const relevance = matched.reduce((sum, t) => {
        const frequencyWeight = Math.log(
          1 + seen.size / (frequency.get(t) ?? 1),
        );
        return (
          sum +
          frequencyWeight * Math.min(1.4, 1 + 0.1 * ((counts.get(t) ?? 1) - 1))
        );
      }, 0);
      return { source, part, matched, score: relevance + (exact ? 2 : 0) };
    })
    .sort((a, b) => b.matched.length - a.matched.length || b.score - a.score)
    .slice(0, 8)
    .map(({ source, part, matched }) => ({ source, part, matched }));
}
