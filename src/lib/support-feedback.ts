import { z } from "zod";

export const feedbackLabels = ["1 · Muito ruim", "2 · Ruim", "3 · Regular", "4 · Boa", "5 · Excelente"] as const;
export const feedbackQuestion = "Como você avalia o atendimento que recebeu?";
export const feedbackSettingsSchema = z.object({
  automatic: z.boolean(),
  automaticConnections: z.array(z.string().regex(/^whatsapp:[a-zA-Z0-9_-]{1,80}$/)).max(50).default([]),
  delayMinutes: z.number().int().min(0).max(120),
  cooldownHours: z.number().int().min(1).max(720),
  question: z.string().trim().min(5).max(250),
  templateId: z.string().trim().max(150),
});
export type FeedbackSettings = z.infer<typeof feedbackSettingsSchema>;
export const defaultFeedbackSettings: FeedbackSettings = {
  automatic: false, automaticConnections: [], delayMinutes: 0, cooldownHours: 24, question: feedbackQuestion, templateId: "",
};
export function automaticFeedback(config: Pick<FeedbackSettings, "automatic" | "automaticConnections">, connection: string) {
  return config.automatic && (!config.automaticConnections.length || config.automaticConnections.includes(connection));
}
export const feedbackScore = z.coerce.number().int().min(1).max(5);
export const feedbackTypes = ["human", "ai", "mixed"] as const;
export const feedbackTypeLabels = {human:"Humano",ai:"IA",mixed:"Misto"} as const;
export function feedbackOptions(id: string) {
  return feedbackLabels.map((title, index) => ({title, id: `wp-csat-${id}-${index + 1}`}));
}
export function parseFeedbackOption(value: unknown) {
  if (typeof value !== "string") return null;
  const match = /^wp-csat-([a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})-([1-5])$/.exec(value);
  return match?.[1] ? { id:match[1], score:Number(match[2]) } : null;
}
