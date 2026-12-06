import { z } from "zod";

export const funnelAiModes = ["manual", "suggest", "automatic"] as const;
export const funnelAiLabels = { manual: "Manual", suggest: "Sugestões", automatic: "Automático" } as const;
export const funnelAiRuleSchema = z.object({
  stageId: z.string().trim().min(1).max(150),
  fields: z.array(z.string().trim().min(1).max(60)).min(1).max(8),
  nextAction: z.string().trim().max(240).optional(),
  quote: z.object({ dueHours: z.number().int().min(1).max(720) }).optional(),
});
export const funnelAiSchema = z.object({
  mode: z.enum(funnelAiModes),
  acceptedStage:z.string().min(1).max(150).nullable().optional(),
  rules: z.array(funnelAiRuleSchema).max(30),
}).superRefine(({mode,rules,acceptedStage},ctx)=>{
  if (mode !== "manual" && !rules.length && !(mode === "automatic" && acceptedStage))
    ctx.addIssue({code:"custom",path:["rules"],message:"Configure ao menos uma etapa com critérios da ficha."});
  if (new Set(rules.map(rule=>rule.stageId)).size !== rules.length)
    ctx.addIssue({code:"custom",path:["rules"],message:"Configure cada etapa apenas uma vez."});
});
export type FunnelAiConfig = z.infer<typeof funnelAiSchema>;
export type FunnelAiRule = z.infer<typeof funnelAiRuleSchema>;

export const funnelQuoteSchema = z.object({ productId: z.uuid().nullable(), productName: z.string().nullable() });
export type FunnelQuote = z.infer<typeof funnelQuoteSchema>;

const comparable = (key: string) => key.normalize("NFD").replace(/\p{Diacritic}|[^\p{Letter}\p{Number}]/gu,"").toLowerCase();
const unknown = new Set(["", "-", "—", "n/a", "na", "não informado", "desconhecido", "a definir", "pendente"]);
export function missingFunnelFields(rule: FunnelAiRule, ficha: Record<string, unknown>) {
  const filled = new Set(Object.entries(ficha).filter(([,value])=>
    typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value)) ||
    (typeof value === "string" && !unknown.has(value.trim().toLowerCase()))
  ).map(([key])=>comparable(key)));
  return rule.fields.filter(field=>!filled.has(comparable(field)));
}
