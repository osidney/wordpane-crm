export const cycles = {
  WEEKLY: "Semanal",
  BIWEEKLY: "Quinzenal",
  MONTHLY: "Mensal",
  BIMONTHLY: "Bimestral",
  QUARTERLY: "Trimestral",
  SEMIANNUALLY: "Semestral",
  YEARLY: "Anual",
} as const;
export type Cycle = keyof typeof cycles;
const annualPeriods: Record<Cycle, number> = {
  WEEKLY: 52,
  BIWEEKLY: 26,
  MONTHLY: 12,
  BIMONTHLY: 6,
  QUARTERLY: 4,
  SEMIANNUALLY: 2,
  YEARLY: 1,
};
export function recurringMetrics(
  rows: {
    status: string;
    cycle: Cycle;
    value: number;
    customer: string;
    deleted?: boolean;
  }[],
) {
  const active = rows.filter((row) => row.status === "ACTIVE" && !row.deleted);
  const arr = active.reduce(
    (sum, row) => sum + Math.round(row.value * 100) * annualPeriods[row.cycle],
    0,
  );
  return {
    mrr: Math.round(arr / 12),
    arr,
    active: active.length,
    customers: new Set(active.map((r) => r.customer)).size,
  };
}
