import { z } from "zod";
const ref = z.string().trim().min(1).max(180);
export const destinationFields = {
  listId: z.uuid().optional(),
  labelIds: z.array(z.uuid()).max(12).optional(),
  rules: z
    .array(
      z.object({
        when: z.enum([
          "missingSite",
          "advertiser",
          "newCompany",
          "restaurant",
          "highFit",
        ]),
        labelId: z.uuid(),
      }),
    )
    .max(5)
    .optional(),
  autoDeal: z
    .object({ funnelId: ref, stageId: ref, confirmed: z.literal(true) })
    .optional(),
};
export const destination = z.object(destinationFields);
export type Destination = z.infer<typeof destination>;
