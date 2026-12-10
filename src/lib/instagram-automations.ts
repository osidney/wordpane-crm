import { z } from "zod";

export const instagramWorkspaceHref = "/automacoes-instagram";

export function instagramKeyword(value: string) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function matchesInstagramKeyword(text: string, keywords: string[], mode: "exact" | "phrase") {
  const value = instagramKeyword(text);
  return keywords.some(keyword => {
    const phrase = instagramKeyword(keyword);
    return Boolean(phrase && (mode === "exact" ? value === phrase : ` ${value} `.includes(` ${phrase} `)));
  });
}

const stage = z.string().min(1).max(128);
const keywords = z.array(z.string().trim().min(1).max(80).refine(value => Boolean(instagramKeyword(value)))).min(1).max(12);
const message = z.string().trim().min(1).refine(value => new TextEncoder().encode(value).length <= 1000,
  "Use até 1.000 bytes na mensagem.");
const instagramPost = z.string().regex(/^\d{1,40}$/);
export const instagramRuleSchema = z.object({
  name: z.string().trim().min(1).max(120),
  postId: instagramPost.nullable(),
  match: z.enum(["exact", "phrase"]),
  keywords,
  repeat: z.enum(["once","day","hour"]).optional(),
  privateText: message,
  publicText: message.nullable(),
  funnelId: stage,
  entryStageId: stage,
  fromStageId: stage.nullable(),
  continuation: z.object({
    keywords,
    toStageId: stage,
    text: message.nullable(),
  }).nullable(),
});
export type InstagramRuleSettings = z.infer<typeof instagramRuleSchema>;

export const instagramMessageVariables = [
  { key: "primeiro_nome", label: "Primeiro nome" },
  { key: "nome", label: "Nome completo" },
  { key: "usuario", label: "@ do participante" },
  { key: "conta_instagram", label: "@ da conta conectada" },
  { key: "automacao", label: "Nome da automação" },
] as const;

function instagramHandle(value: string | null | undefined) {
  const username = value?.trim().replace(/^@/, "");
  return username && /^[a-z0-9._]{1,30}$/i.test(username) ? "@" + username : "";
}

export function renderInstagramAutomationMessage(template: string, data: {
  fullName?: string | null; username?: string | null; account?: string | null; automation?: string | null;
}) {
  const fullName = data.fullName?.trim().replace(/\s+/gu, " ").slice(0, 160) ?? "";
  const username = instagramHandle(data.username);
  const values = {
    primeiro_nome: fullName.split(" ", 1)[0] || username,
    nome: fullName || username,
    usuario: username,
    conta_instagram: instagramHandle(data.account),
    automacao: data.automation?.trim() ?? "",
  };
  let missing = false;
  const text = template.replace(/\{\{\s*(primeiro_nome|nome|usuario|conta_instagram|automacao)\s*(?:\|([^{}\n]*))?\}\}/gu,
    (_match, key: keyof typeof values, fallback?: string) => {
      const value = values[key] || fallback?.trim();
      if (!value) missing = true;
      return value ?? "";
    });
  return (missing ? text.replace(/,[ \t]*(?=[.!?;:\n]|$)/gu, "").replace(/[ \t]+(?=[,.!?;:])/gu, "").replace(/ {2,}/gu, " ") : text).trim() || "Olá!";
}
