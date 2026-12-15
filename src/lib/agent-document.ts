import { z } from "zod";

export const pdfLimit = 5 * 1024 * 1024;
export const documentSchema = z.strictObject({
  id: z.string().regex(/^[a-f0-9]{64}$/),
  name: z
    .string()
    .max(120)
    .regex(/^[\p{L}\p{N}_][\p{L}\p{N}_ .()-]*\.pdf$/iu),
});
export type AgentDocument = z.infer<typeof documentSchema>;

export function documentChannel(channel: string) {
  return channel.startsWith("wa:") || channel.startsWith("meta:");
}
