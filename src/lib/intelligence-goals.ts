import { z } from "zod";

export const metrics = {
  revenue: "Valor vendido",
  wins: "Vendas ganhas",
  clients: "Novos clientes",
  recovered: "Negociações recuperadas",
};
export type Metric = keyof typeof metrics;
const quantity = z.int().min(1).max(999999999999);
const split = z.object({
  agent: z.string().trim().min(1).max(160),
  quota: quantity,
});
export const goalCommand = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("archive"), id: z.uuid() }),
    z.object({
      kind: z.literal("create"),
      starts: z.iso.date(),
      ends: z.iso.date(),
      metric: z.enum(["revenue", "wins", "clients", "recovered"]),
      target: quantity,
      allocations: z.array(split).min(1).max(40),
      guidance: z.boolean().default(false),
    }),
  ])
  .refine(
    (c) =>
      c.kind === "archive" ||
      (c.starts >= "2000-01-01" &&
        c.ends >= c.starts &&
        Date.parse(c.ends) - Date.parse(c.starts) < 366 * 86400000 &&
        new Set(c.allocations.map((a) => a.agent)).size ===
          c.allocations.length &&
        c.allocations.reduce((sum, a) => sum + a.quota, 0) === c.target),
    "Confira o período de até 366 dias e a distribuição exata da meta entre agentes distintos.",
  );
export type GoalCommand = z.infer<typeof goalCommand>;
export type Allocation = z.infer<typeof split> & { name: string };
export type Goal = {
  id: string;
  starts: string;
  ends: string;
  metric: Metric;
  currency: string;
  guidance: boolean;
  allocations: Allocation[];
};
export type GoalProgress = Goal & {
  actual: number;
  target: number;
  shares: (Allocation & { actual: number; behind: boolean })[];
};
export type GoalsView = {
  today: string;
  currency: string;
  agents: { id: string; name: string }[];
  goals: GoalProgress[];
};
export function divide(target: number, n: number) {
  return Array.from(
    { length: n },
    (_, i) => Math.floor(target / n) + (i < target % n ? 1 : 0),
  );
}
export function formatGoal(metric: Metric, currency: string, value: number) {
  return metric === "revenue"
    ? (value / 100).toLocaleString("pt-BR", { style: "currency", currency })
    : value.toLocaleString("pt-BR");
}
export function progress(
  g: Goal,
  today: string,
  totals: Map<string, number>,
): GoalProgress {
  const elapsed =
    (Date.parse(today) - Date.parse(g.starts)) /
    (Date.parse(g.ends) - Date.parse(g.starts) + 86400000);
  const shares = g.allocations.map((a) => {
    const actual = totals.get(a.agent) ?? 0;
    return {
      ...a,
      actual,
      behind: today <= g.ends && elapsed > 0 && actual < a.quota * elapsed,
    };
  });
  return {
    ...g,
    shares,
    target: shares.reduce((n, s) => n + s.quota, 0),
    actual: shares.reduce((n, s) => n + s.actual, 0),
  };
}
