import { z } from "zod";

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
