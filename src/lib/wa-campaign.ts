import { reactivationRule } from "./agent-reactivation";
import { cardValues } from "./wa-carousel";
import { z } from "zod";
import { interactiveSchema } from "./uazapi-interactive";
export const segment = z.object({
  label:z.uuid().optional(), segment:z.uuid().optional(),
  funnel: z.string().max(160),
  stage: z.string().max(160),
  owner: z.string().max(160),
  service: z.string().max(150),
  idle: z.number().int().min(0).max(730),
});
export const emptySegment = {
  funnel: "",
  stage: "",
  owner: "",
  service: "",
  idle: 0,
};
const campaignMedia = z.object({
  kind: z.literal("media"),
  assetId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(160),
  caption: z.string().trim().max(950),
});
const campaignPoll = z.object({
  kind: z.literal("poll"),
  question: z.string().trim().min(1).max(240),
  choices: z.array(z.string().trim().min(1).max(90)).min(2).max(12)
    .refine((values) => new Set(values.map((s) => s.toLocaleLowerCase("pt-BR"))).size === values.length, "Use opções diferentes na enquete."),
  multiple: z.boolean(),
});
export const content = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("text"),
    body: z.string().trim().min(1).max(950),
    actions: z.boolean(),
    booking: z.boolean(),
  }),
  z.object({
    kind: z.literal("interactive"),
    model: z.string().max(160),
    data: interactiveSchema,
  }),
  z.object({
    kind: z.literal("meta"),
    cards: z.array(cardValues).min(2).max(10).optional(),
    model: z.string().min(1).max(160),
    variables: z.array(z.string().trim().min(1).max(250)).max(10),
  }),
  campaignMedia,
  campaignPoll,
]);
export const contactIds = z.array(z.string().min(1).max(160));
export const cadence = z.object({
  batchSize: z.number().int().min(1).max(10000),
  pauseMinutes: z.number().int().min(1).max(10080),
});
export const defaultCadence = { batchSize: 10, pauseMinutes: 5 };
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const deliveryRules = z.object({
  delaySeconds: z.number().int().min(0).max(86400).optional(),
  dailyLimit: z.number().int().min(1).max(1000000).optional(),
  window: z.object({
    days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
    start: clockTime,
    end: clockTime,
  }).refine(w => w.end > w.start, "O fim da janela deve ser depois do início.").optional(),
});
const quantity = z.number().int().min(1).max(2147483647);
export const campaign = z.object({
  reactivation: reactivationRule.optional(),
  deliveryRules: deliveryRules.optional(),
  startsAt: z.iso.datetime().optional(),
  cadence: cadence.optional(),
  name: z.string().trim().min(1).max(100),
  sender: z.string().min(1).max(160),
  filters: segment,
  contactIds: contactIds.optional(),
  first: content,
  distribution: z.enum(["manual", "balanced"]).optional(),
  goal: z.enum(["replies", "sales", "revenue"]).optional(),
  alternatives: z.array(z.object({ quantity, message: content })).max(4).optional(),
  follow: content.nullable(),
  replyStage: z.string().max(160).optional(),
  hours: z.number().int().min(1).max(720),
});
export type Spec = z.infer<typeof campaign>;
export type Content = Spec["first"];
export type Filters = Spec["filters"];
export function personalize(text: string, name: string) {
  return text
    .replaceAll("{{nome}}", () => name)
    .replaceAll("{{primeiro_nome}}", () => name.trim().split(/\s+/)[0] || name);
}

const draftContent = z.discriminatedUnion("kind", [
  content.options[0].extend({ body: z.string().max(950) }),
  content.options[1],
  content.options[2].extend({
    cards: z
      .array(
        cardValues.extend({
          media: z.string().max(2048),
          variables: z.array(z.string().max(250)).max(10),
        }),
      )
      .max(10)
      .optional(),
    model: z.string().max(160),
    variables: z.array(z.string().max(250)).max(10),
  }),
  campaignMedia.extend({ assetId: z.string().max(36), fileName: z.string().max(160) }),
  campaignPoll.extend({ question: z.string().max(240), choices: z.array(z.string().max(90)).max(12) }),
]);
export const draftCampaign = campaign.extend({
  sender: z.string().max(160),
  first: draftContent,
  alternatives: z.array(z.object({ quantity, message: draftContent })).max(4).optional(),
  follow: draftContent.nullable(),
});
