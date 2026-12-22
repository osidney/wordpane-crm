export type Passage = { seconds: number | null; text: string };
export function passages(source = ""): Passage[] {
  const list: Passage[] = [];
  let current: Passage | undefined;
  for (const row of source.replace(/\r/g, "").split("\n")) {
    const line = row.trim();
    if (!line) {
      current = undefined;
      continue;
    }
    if (/^WEBVTT\b|^\d+$/.test(line)) continue;
    const stamp = line.match(
      /^\[?(?:(\d{1,2}):)?(\d{1,4}):([0-5]\d)(?:[.,]\d+)?\]?(?:\s+|$)/,
    );
    if (stamp) {
      const seconds =
        Number(stamp[1] || 0) * 3600 + Number(stamp[2]) * 60 + Number(stamp[3]);
      const tail = line.slice(stamp[0].length);
      current = {
        seconds: seconds <= 86400 ? seconds : null,
        text: tail.startsWith("-->") ? "" : tail,
      };
      list.push(current);
    } else if (current) {
      current.text = (current.text + " " + line).trim();
    } else {
      current = { text: line, seconds: null };
      list.push(current);
    }
  }
  return list.filter((x) => x.text);
}
export function timeLabel(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}
export function contextFor(question: string, source: string | undefined) {
  const terms = new Set(
    question
      .toLowerCase()
      .split(/[^\p{L}\d]+/u)
      .filter((t) => t.length > 3),
  );
  const blocks = passages(source).flatMap((p) =>
    Array.from({ length: Math.ceil(p.text.length / 900) }, (_, i) => ({
      ...p,
      text: p.text.slice(i * 900, (i + 1) * 900),
    })),
  );
  const ranked = blocks.map((p, index) => ({
    p,
    index,
    score: p.text
      .toLowerCase()
      .split(/[^\p{L}\d]+/u)
      .reduce((n, w) => n + Number(terms.has(w)), 0),
  }));
  return ranked
    .sort((a, b) => b.score - a.score)
    .slice(0, 30)
    .sort((a, b) => a.index - b.index)
    .map(({ p }) => p);
}
