import { z } from "zod";

const days = z.int().min(1).max(730);
export const reactivationRule = z.strictObject({ idle: days, frequency: days });
export const reactivationAudience = reactivationRule.extend({
  sender: z.string().min(1).max(160),
  stage: z.string().max(160),
  service: z.string().trim().max(150),
});
export type Audience = z.infer<typeof reactivationAudience>;
export type ReactivationOptions = {
  connections: { id: string; name: string; provider: string }[];
  stages: { id: string; name: string }[];
};
export type ReactivationPreview = {
  eligible: number;
  excluded: number;
  reasons: Record<string, number>;
  examples: string[];
  token: string;
};
