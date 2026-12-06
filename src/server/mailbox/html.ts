import sanitize from "sanitize-html";
import type { MailAttachment } from "@/lib/mailbox";

type EmbeddedFile = MailAttachment & { cid?: string; mime?: string };
const rasterImage = /^image\/(?:png|jpeg|gif|webp|avif)$/i;
const color = /^(?:#[0-9a-f]{3,8}|[a-z]{1,20}|rgba?\([\d\s.,%]+\))$/i;
const length = /^\d+(?:\.\d+)?(?:px|pt|em|rem|%)?$/;
const contentId = (value: string) => value.trim().replace(/^<|>$/g, "");

function webUrl(value: string | undefined, protocols: string[]) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (protocols.includes(url.protocol) && !url.username && !url.password) return url.href;
  } catch {
    return undefined;
  }
}

export function renderMailHtml(source: string, attachments: EmbeddedFile[], remote: boolean) {
  const inline = new Map(attachments.flatMap(file =>
    file.cid && file.mime && rasterImage.test(file.mime) && /^[\w+/=]+$/.test(file.data)
      ? [[contentId(file.cid), "data:" + file.mime + ";base64," + file.data] as const] : []));
  let hasRemoteImages = false;
  let embeddedSize = 0;
  const html = sanitize(source, {
    allowedTags: [...sanitize.defaults.allowedTags, "img", "center", "font"],
    allowedAttributes: {
      "*": ["style", "dir"],
      a: ["href", "target", "rel"],
      img: ["src", "alt", "title", "width", "height", "referrerpolicy"],
      table: ["width", "cellspacing", "cellpadding", "align", "bgcolor"],
      td: ["width", "height", "colspan", "rowspan", "align", "valign", "bgcolor"],
      th: ["colspan", "rowspan", "align"],
      font: ["color", "size", "face"],
    },
    allowedStyles: {
      "*": {
        color: [color], "background-color": [color],
        "font-size": [length], "line-height": [length], width: [length], "max-width": [length],
        "font-weight": [/^(normal|bold|[1-9]00)$/],
        "text-align": [/^(left|center|right|justify)$/],
        "text-decoration": [/^(none|underline|line-through)$/],
        "font-style": [/^(normal|italic)$/],
        padding: [length], margin: [length],
      },
    },
    allowedSchemes: ["https", "http", "mailto", "tel"],
    allowedSchemesByTag: { img: ["https", "data"] },
    allowProtocolRelative: false,
    transformTags: {
      a: (tagName, attrs) => {
        const href = webUrl(attrs.href, ["https:", "http:", "mailto:", "tel:"]);
        return { tagName, attribs: href ? { ...attrs, href, target: "_blank", rel: "noopener noreferrer" } : {} };
      },
      img: (tagName, attrs) => {
        const original = attrs.src || "";
        const external = webUrl(original, ["https:"]);
        hasRemoteImages ||= !!external;
        let src: string | undefined;
        if (original.toLowerCase().startsWith("cid:")) {
          const id = original.slice(4);
          try { src = inline.get(contentId(decodeURIComponent(id))); }
          catch { src = inline.get(contentId(id)); }
        } else if (remote) {
          src = external;
        }
        if (src?.startsWith("data:")) {
          if (embeddedSize + src.length > 6 * 1024 * 1024) src = undefined;
          else embeddedSize += src.length;
        }
        if (!src) return { tagName: "span", attribs: {}, text: attrs.alt || "" };
        return { tagName, attribs: { ...attrs, src, referrerpolicy: "no-referrer" } };
      },
    },
  });
  return { html, hasRemoteImages };
}
