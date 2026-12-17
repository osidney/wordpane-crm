import { z } from "zod";
export const objections = {
  price: "Preço",
  timing: "Prazo",
  fit: "Adequação",
  trust: "Confiança",
  other: "Outra",
};
export const responses = {
  answered: "Atendimento realizado",
  unanswered: "Sem resposta",
  objection: "Objeção",
};
export const reviewSchema = z
  .strictObject({
    revision: z.int().nonnegative(),
    result: z.enum(["answered", "unanswered", "objection"]).nullable(),
    objection: z.enum(["price", "timing", "fit", "trust", "other"]).nullable(),
    agent: z.string().trim().min(1).max(200).nullable(),
    finalCents: z.int().min(0).max(2147483647).nullable().optional(),
  })
  .refine((v) => (v.result === "objection") === (v.objection !== null));
export type Review = z.infer<typeof reviewSchema>;
export type ReviewData = Review & {
  agents: { id: string; name: string }[];
  admin: boolean;
  delivery: string;
};
export type AttemptMetric = {
  channel: "call" | "whatsapp" | "email";
  agent: string;
  actor: string;
  attempts: number;
  answered: number;
  objections: number;
  sales: number;
  refusals: number;
  finalCents: number;
  pending: number;
  estimated: number;
  unknown: number;
  categories: string[];
};
