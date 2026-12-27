import { z } from "zod";
import { defaults } from "@/lib/academy-plan";

const weeklyGoal = z.number().int().min(1).max(30);
const delay = z.number().int().min(1).max(90);

export const goalSchema = z.object({
  personal: weeklyGoal.nullable(),
  muted: z.boolean(),
  whatsapp: z.boolean(),
}).strict();

export const ruleSchema = z.object({
  action: z.literal("save"),
  reminders: z.boolean(),
  news: z.boolean(),
  support: z.boolean(),
  startDays: delay.default(defaults.startDays),
  idleDays: delay.default(defaults.idleDays),
  repeatDays: z.number().int().min(1).max(30).default(defaults.repeatDays),
  limit: z.number().int().min(1).max(5).default(defaults.limit),
  channel: z.enum(["email", "whatsapp"]).default(defaults.channel),
  weeklyGoal: weeklyGoal.default(defaults.weeklyGoal),
});
