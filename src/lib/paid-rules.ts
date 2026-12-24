import { z } from "zod";
import { providers } from "./marketing";

const ref = z.string().trim().min(1).max(180);
export const paidRule = z
  .object({
    name: z.string().trim().min(2).max(90),
    provider: z.enum(providers),
    account: ref,
    campaign: ref,
    scope: z.enum(["campaign", "group", "ad"]),
    target: ref,
    move: ref.optional(),
    assign: ref.optional(),
    add: z.uuid().optional(),
    task: z
      .object({
        member: ref,
        title: z.string().trim().min(2).max(140),
        hours: z.int().min(1).max(720),
        product: z.uuid().optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (c) =>
      !!(c.assign || c.add || c.move || c.task) &&
      (c.scope !== "campaign" || c.campaign === c.target),
  );
export type PaidRule = z.infer<typeof paidRule>;
export type PaidMatch = {
  provider: string;
  account: string;
  campaign: string;
  group?: string;
  ad?: string;
};
export function pickPaidRule<T extends { config: PaidRule }>(
  rules: T[],
  origin: PaidMatch,
) {
  for (const scope of ["ad", "group", "campaign"] as const) {
    const hits = rules.filter(
      ({ config: c }) =>
        c.provider === origin.provider &&
        c.account === origin.account &&
        c.campaign === origin.campaign &&
        c.scope === scope &&
        c.target === origin[scope],
    );
    if (hits.length) return hits.length === 1 ? hits[0] : undefined;
  }
}
