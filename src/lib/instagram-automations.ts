import { instagramStepsSchema } from "./instagram-steps";
import { z } from "zod";

export const instagramWorkspaceHref = "/automacoes-instagram";

const emoji = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u;
const tokens =
  /[#*0-9]\u20e3|[\p{L}\p{N}]+|\p{Regional_Indicator}{2}|\p{Extended_Pictographic}\p{Emoji_Modifier}?(?:\u200d\p{Extended_Pictographic}\p{Emoji_Modifier}?)*/gu;

export function instagramKeyword(value: string, includeEmoji = true) {
  const plain = value
    .normalize("NFKD")
    .replace(/(?!\u20e3)\p{M}/gu, "")
    .toLowerCase();
  return includeEmoji
    ? (plain.match(tokens)?.join(" ") ?? "")
    : plain.replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function matchesInstagramKeyword(
  text: string,
  keywords: string[],
  mode: "exact" | "phrase",
) {
  const plain = instagramKeyword(text, false);
  const rich = instagramKeyword(text);
  return keywords.some((keyword) => {
    const value = emoji.test(keyword) ? rich : plain;
    const phrase = instagramKeyword(keyword);
    return Boolean(
      phrase &&
      (mode === "exact"
        ? value === phrase
        : ` ${value} `.includes(` ${phrase} `)),
    );
  });
}

const stage = z.string().min(1).max(128);
const keywords = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(80)
      .refine((value) => Boolean(instagramKeyword(value))),
  )
  .min(1)
  .max(12);
const message = z
  .string()
  .trim()
  .min(1)
  .refine(
    (value) => new TextEncoder().encode(value).length <= 1000,
    "Use até 1.000 bytes na mensagem.",
  );
const instagramPost = z.string().regex(/^\d{1,40}$/);
const label = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .refine((value) => Boolean(instagramKeyword(value)));
export const instagramButtonsSchema = z
  .array(
    z.union([
      z.object({
        type: z.literal("url"),
        label,
        url: z
          .string()
          .trim()
          .max(2048)
          .url()
          .refine((raw) => {
            try {
              const parsed = new URL(raw);
              return (
                /^https:\/\/[^/\s]/i.test(raw) &&
                !/[\s\\]/.test(raw) &&
                parsed.protocol === "https:" &&
                !parsed.username &&
                !parsed.password
              );
            } catch {
              return false;
            }
          }, "Informe um link HTTPS válido, sem credenciais."),
      }),
      z.object({ type: z.enum(["human", "reply"]), label }),
    ]),
  )
  .max(3)
  .refine(
    (items) =>
      items.every(
        (item) => (item.type === "url") === (items[0]?.type === "url"),
      ),
    "Escolha links ou respostas rápidas, sem misturar os formatos.",
  )
  .refine(
    (items) =>
      new Set(items.map((item) => instagramKeyword(item.label))).size ===
      items.length,
    "Use títulos diferentes para cada botão.",
  );
export type InstagramButtons = z.infer<typeof instagramButtonsSchema>;

export const instagramRuleSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    postId: instagramPost.nullable(),
    postIds: z.array(instagramPost).min(2).max(500).optional(),
    futureOnly: z.literal(true).optional(),
    steps: instagramStepsSchema(
      instagramButtonsSchema,
      keywords,
      message,
    ).optional(),
    match: z.enum(["exact", "phrase"]),
    keywords,
    repeat: z.enum(["once", "day", "hour"]).optional(),
    privateText: message,
    publicText: message.nullable(),
    publicVariants: z.array(message).max(4).optional(),
    buttons: instagramButtonsSchema.optional(),
    buttonMode: z.enum(["after_reply", "immediate"]).optional(),
    buttonText: message.optional(),
    agentId: z.string().trim().min(1).max(128).optional(),
    product: z.string().trim().min(1).max(160).optional(),
    funnelId: stage,
    entryStageId: stage,
    fromStageId: stage.nullable(),
    continuation: z
      .object({
        keywords,
        toStageId: stage,
        text: message.nullable(),
      })
      .nullable(),
  })
  .superRefine((rule, ctx) => {
    if (
      (rule.futureOnly && rule.postId) ||
      (rule.postIds &&
        (rule.postId !== rule.postIds[0] ||
          new Set(rule.postIds).size !== rule.postIds.length))
    )
      ctx.addIssue({
        code: "custom",
        message: "Confira a seleção de publicações e remova IDs repetidos.",
      });
    if (
      rule.steps?.length &&
      (rule.continuation ||
        (rule.buttons?.length && rule.buttonMode !== "immediate"))
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Configure a continuação e os botões após a resposta dentro da sequência.",
      });
    if (rule.publicVariants?.length && !rule.publicText)
      ctx.addIssue({
        code: "custom",
        message: "Preencha a resposta pública antes de cadastrar variações.",
      });
    if (!rule.buttons?.length) return;
    const immediate = rule.buttonMode === "immediate";
    if (immediate && rule.buttons[0]?.type !== "url")
      ctx.addIssue({
        code: "custom",
        message: "Envie respostas rápidas somente após uma resposta no Direct.",
      });
    const text = immediate
      ? rule.privateText
      : rule.continuation?.text || rule.buttonText;
    if (rule.buttons[0]?.type === "url" && text && text.length > 640)
      ctx.addIssue({
        code: "custom",
        message: "Use até 640 caracteres na mensagem com links.",
      });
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

export function renderInstagramAutomationMessage(
  template: string,
  data: {
    fullName?: string | null;
    username?: string | null;
    account?: string | null;
    automation?: string | null;
  },
) {
  const fullName =
    data.fullName?.trim().replace(/\s+/gu, " ").slice(0, 160) ?? "";
  const username = instagramHandle(data.username);
  const values = {
    primeiro_nome: fullName.split(" ", 1)[0] || username,
    nome: fullName || username,
    usuario: username,
    conta_instagram: instagramHandle(data.account),
    automacao: data.automation?.trim() ?? "",
  };
  let missing = false;
  const text = template.replace(
    /\{\{\s*(primeiro_nome|nome|usuario|conta_instagram|automacao)\s*(?:\|([^{}\n]*))?\}\}/gu,
    (_match, key: keyof typeof values, fallback?: string) => {
      const value = values[key] || fallback?.trim();
      if (!value) missing = true;
      return value ?? "";
    },
  );
  return (
    (missing
      ? text
          .replace(/,[ \t]*(?=[.!?;:\n]|$)/gu, "")
          .replace(/[ \t]+(?=[,.!?;:])/gu, "")
          .replace(/ {2,}/gu, " ")
      : text
    ).trim() || "Olá!"
  );
}
