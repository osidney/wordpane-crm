import { z } from "zod";
import { isStageEmoji } from "@/lib/stage-appearance";

export const stageAppearanceFields = {
  color: z.string().regex(/^#[0-9a-f]{6}$/i).nullable().optional(),
  emoji: z.string().refine(isStageEmoji).nullable().optional(),
};
