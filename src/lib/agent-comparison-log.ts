import { z } from "zod";
import { suiteSchema } from "./agent-compare";
import { outputSchema } from "./agent-team";

const profile = z.object({
  id: z.string().min(1).max(160),
  name: z.string().max(180),
  model: z.string().max(180),
});
const result = z.object({
  commercial: z.object({
    catalog: z.enum(["forbidden", "disabled", "empty", "loaded"]),
    items: z.int().nonnegative(),
    offers: z.int().nonnegative(),
    products: z.int().nonnegative(),
    outcome: z.enum(["available", "verified", "clarify", "blocked"]),
    reason: z.enum(["no_catalog", "ambiguous", "price", "condition", "proposal", "currency", "document", "product", "unrecognized"]).optional(),
    resolution: z.enum(["catalog_price", "clarification", "review"]).optional(),
  }).transform(data => ({ ...data, matched: [] as string[] })).optional(),
  model: z.string().max(256).nullish(),
  result: outputSchema.nullish(),
  agent: z.string().max(160).optional(),
  reason: z.string().max(1000),
  score: z.number().min(0).max(100).nullish(),
  assessment: z.string().max(3000).nullish(),
});
export const comparisonLog = z
  .object({
    revision: z.int().min(0).max(2147483647),
    draft: z.boolean(),
    profiles: z.tuple([profile, profile]),
    suite: suiteSchema,
    list: z.array(result).max(10),
  })
  .refine(
    ({ profiles, suite, list }) =>
      profiles[0].id !== profiles[1].id &&
      list.length === 2 * suite.cases.length &&
      list.every((r, i) => !r.agent || r.agent === profiles[i % 2]!.id),
    "Confira os perfis e os resultados de todos os casos.",
  );
export type ComparisonLog = z.infer<typeof comparisonLog>;
export type StoredComparison = ComparisonLog & { id: string; created: string };

// Preserve case and agent identity even if A/B and the order of prompts changed.
export function baseline(
  runs: StoredComparison[],
  current: StoredComparison,
  index: number,
) {
  const profile = current.profiles[index % 2]!;
  const sample = current.suite.cases[Math.floor(index / 2)]!;
  const identical = (c: typeof sample) =>
    c.text === sample.text && c.expected === sample.expected;
  const occurrence = current.suite.cases
    .slice(0, Math.floor(index / 2))
    .filter(identical).length;
  const revision = current.draft ? current.revision : current.revision - 1;
  for (const row of runs) {
    if (
      row.id === current.id ||
      row.revision !== revision ||
      row.suite.minimum !== current.suite.minimum ||
      (current.draft && row.draft)
    )
      continue;
    const column = row.profiles.findIndex((p) => p.id === profile.id);
    if (column === -1) continue;
    const candidate = row.suite.cases
      .map((c, i) => (identical(c) ? i : -1))
      .filter((i) => i >= 0)[occurrence];
    if (candidate === undefined) continue;
    const prior = row.list[candidate * 2 + column]!;
    return {
      revision,
      draft: row.draft,
      prior,
      model: prior.model || row.profiles[column]!.model || "Padrão",
    };
  }
}
