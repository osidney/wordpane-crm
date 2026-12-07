import { Fragment } from "react";
import { splitLinks } from "@/lib/linkify";
import { splitWhatsAppText } from "@/lib/whatsapp-format";

function links(text: string) {
  return splitLinks(text).map((part, index) =>
    part.type === "link" ? (
      <a
        key={index}
        href={part.href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="break-all text-brand-ink underline underline-offset-2 hover:opacity-80"
      >
        {part.text}
      </a>
    ) : (
      part.text
    )
  );
}

const formattedText = {
  bold: "strong",
  italic: "em",
  strike: "s",
} as const;

function inline(text: string) {
  return splitWhatsAppText(text).map((part, index) => {
    if (part.format === "plain") return <Fragment key={index}>{links(part.text)}</Fragment>;
    if (part.format === "code") return <code key={index} className="font-mono">{part.text}</code>;
    const Tag = formattedText[part.format];
    return <Tag key={index}>{inline(part.text)}</Tag>;
  });
}

/** Mantém links clicáveis e exibe a formatação nativa sem interpretar HTML. */
export function LinkedText({ text, whatsapp = false }: { text: string | null | undefined; whatsapp?: boolean }) {
  if (!text) return null;
  if (!whatsapp) return <>{links(text)}</>;

  let inCode = false;
  let pendingCode = "";
  return <>{text.split("\n").map((line, index, lines) => {
    const nextLine = index < lines.length - 1 ? "\n" : "";
    const wasInCode = inCode;
    inCode = line.split("```").length % 2 === 0 ? !inCode : inCode;
    if (wasInCode || inCode) {
      pendingCode += line + nextLine;
      if (inCode && nextLine) return null;
      const code = pendingCode;
      pendingCode = "";
      return <Fragment key={index}>{inline(code)}</Fragment>;
    }
    if (line.startsWith("> ")) {
      return <span key={index} className="border-l-2 border-current/30 pl-2 italic">{inline(line.slice(2))}{nextLine}</span>;
    }
    return <Fragment key={index}>
      {inline(line.replace(/^[-*] /, "• "))}{nextLine}
    </Fragment>;
  })}</>;
}
