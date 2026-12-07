export type WhatsAppFormat =
  | "bold" | "italic" | "strike" | "monospace" | "code"
  | "bullet" | "number" | "quote";

const marks = { bold: "*", italic: "_", strike: "~", monospace: "```", code: "`" };

export function formatWhatsAppSelection(
  value: string,
  start: number,
  end: number,
  format: WhatsAppFormat,
) {
  if (format === "bullet" || format === "number" || format === "quote") {
    const lineStart = start === 0 ? 0 : value.lastIndexOf("\n", start - 1) + 1;
    const lastCharacter = end > start && value[end - 1] === "\n" ? end - 1 : end;
    const nextLine = value.indexOf("\n", lastCharacter);
    const lineEnd = nextLine === -1 ? value.length : nextLine;
    const lines = value.slice(lineStart, lineEnd).split("\n");
    const prefix = format === "bullet" ? /^[-*] / : format === "number" ? /^\d+\. / : /^> /;
    const remove = lines.every(line => prefix.test(line));
    const replacement = lines.map((line, index) => {
      if (remove) return line.replace(prefix, "");
      if (prefix.test(line)) return line;
      const marker = format === "number" ? `${index + 1}. ` : format === "bullet" ? "- " : "> ";
      return marker + line;
    }).join("\n");
    const selectionEnd = lineStart + replacement.length;
    return {
      value: value.slice(0, lineStart) + replacement + value.slice(lineEnd),
      start: start === end ? selectionEnd : lineStart,
      end: selectionEnd,
    };
  }

  const mark = marks[format];
  const selected = value.slice(start, end);
  const trimmed = selected.trim();
  const left = trimmed ? start + selected.length - selected.trimStart().length : start;
  const right = trimmed ? end - (selected.length - selected.trimEnd().length) : end;
  if (trimmed.startsWith(mark) && trimmed.endsWith(mark) && trimmed.length > mark.length * 2) {
    const content = trimmed.slice(mark.length, -mark.length);
    return { value: value.slice(0, left) + content + value.slice(right), start: left, end: left + content.length };
  }
  if (left >= mark.length && value.slice(left - mark.length, left) === mark && value.slice(right, right + mark.length) === mark) {
    return {
      value: value.slice(0, left - mark.length) + value.slice(left, right) + value.slice(right + mark.length),
      start: left - mark.length,
      end: right - mark.length,
    };
  }
  return {
    value: value.slice(0, left) + mark + value.slice(left, right) + mark + value.slice(right),
    start: left + mark.length,
    end: right + mark.length,
  };
}

type InlineFormat = "plain" | "bold" | "italic" | "strike" | "code";
type TextPart = { format: InlineFormat; text: string };

const inlineFormatPatterns = /(^|[\s(\[{"“‘])(?:```([\s\S]+?)```|`([^\s`][^`\n]*?)`|\*([^\s*][^*\n]*?)\*|_([^\s_][^_\n]*?)_|~([^\s~][^~\n]*?)~)(?=$|[^\p{L}\p{N}])/gu;

export function splitWhatsAppText(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(inlineFormatPatterns)) {
    const [raw, prefix, fenced, inlineCode, bold, italic, strike] = match;
    const content = fenced ?? inlineCode ?? bold ?? italic ?? strike;
    if (!content || ((bold || italic || strike) && /\s$/.test(content))) continue;
    const start = match.index + (prefix?.length ?? 0);
    if (start > cursor) parts.push({ format: "plain", text: text.slice(cursor, start) });
    const format = fenced || inlineCode ? "code" : bold ? "bold" : italic ? "italic" : "strike";
    parts.push({ format, text: content });
    cursor = match.index + raw.length;
  }
  if (cursor < text.length) parts.push({ format: "plain", text: text.slice(cursor) });
  return parts;
}
