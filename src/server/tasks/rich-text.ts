import sanitizeHtml from "sanitize-html";

export function sanitizeTaskRichText(html: string | null | undefined): string | null {
  if (!html) return null;
  const clean = sanitizeHtml(html, {
    allowedTags: [
      "p", "br", "strong", "b", "em", "i", "u", "s", "del",
      "h3", "h4", "ul", "ol", "li", "blockquote", "code", "pre", "a",
    ],
    allowedAttributes: { a: ["href", "target", "rel"], ol: ["start"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
    transformTags: {
      a: (_tag, { href }): sanitizeHtml.Tag => href && /^(?:https?:\/\/|mailto:)/i.test(href)
        ? { tagName: "a", attribs: { href, target: "_blank", rel: "noopener noreferrer" } }
        : { tagName: "span", attribs: {} },
    },
  }).trim();
  return clean || null;
}
