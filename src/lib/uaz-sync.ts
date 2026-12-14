import { z } from "zod";

const command = z
  .string()
  .trim()
  .min(2)
  .max(48)
  .regex(/^[^\r\n]+$/);
export const syncModes = z.enum(["full", "selective", "registered"]);
export const syncPolicy = z
  .object({
    mode: syncModes,
    start: command,
    stop: command,
    stageId: z.string().min(1).max(128).nullable(),
    assigneeId: z.string().min(1).max(128).nullable(),
    ai: z.boolean(),
  })
  .refine(
    (p) => p.start !== p.stop,
    "Use comandos diferentes para ativar e pausar.",
  );
export type SyncPolicy = z.infer<typeof syncPolicy>;
export const defaultSync: SyncPolicy = {
  mode: "full",
  start: "🚀🚀",
  stop: "🔒🔒",
  stageId: null,
  assigneeId: null,
  ai: false,
};
