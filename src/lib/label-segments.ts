import { z } from "zod";

const id = z.uuid().toLowerCase();
export const segmentFilter = z
  .object({
    mode: z.enum(["all", "any"]),
    included: z.array(id).max(30),
    excluded: z.array(id).max(30),
    days: z.int().min(0).max(3650),
  })
  .refine((v) => {
    const ids = [...v.included, ...v.excluded];
    return (ids.length > 0 || v.days > 0) && new Set(ids).size === ids.length;
  }, "Escolha ao menos um critério e não repita etiquetas.");
export type SegmentFilter = z.infer<typeof segmentFilter>;
export const segmentCommand = z.discriminatedUnion("op", [
  z.object({ op: z.literal("preview"), filter: segmentFilter }),
  z.object({
    op: z.literal("save"),
    id: id.optional(),
    name: z.string().trim().min(1).max(72),
    filter: segmentFilter,
  }),
  z.object({ op: z.literal("archive"), id }),
]);
