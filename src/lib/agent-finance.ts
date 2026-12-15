import { z } from "zod";
const money = z.number().min(0).max(1000000);
export const financeSchema = z.strictObject({
  company: money,
  channels: z.record(z.string().min(1).max(200), money),
  reserve: money,
  thresholds: z.array(z.int().min(1).max(100)).max(10),
  recipients: z.array(z.string().min(1).max(180)).max(100),
});
export type Settings = z.infer<typeof financeSchema>;
export const defaults: Settings = {
  company: 0,
  channels: {},
  reserve: 0,
  thresholds: [80, 100],
  recipients: [],
};
export type Spend = {
  agent: string;
  channel: string;
  amount: number;
  pending: number;
  known: number;
  count: number;
};
export function forecast(rows: Spend[], date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const days = new Date(Date.UTC(year!, month!, 0)).getUTCDate();
  const sums = rows.reduce(
    (s, r) => ({
      amount: s.amount + r.amount,
      pending: s.pending + r.pending,
      known: s.known + r.known,
      count: s.count + r.count,
    }),
    { amount: 0, pending: 0, known: 0, count: 0 },
  );
  return {
    ...sums,
    projection: sums.known ? (sums.amount * days) / day! : null,
    coverage: sums.count ? Math.floor((100 * sums.known) / sums.count) : null,
  };
}
export function reached(amount: number, limit: number, thresholds: number[]) {
  return [...new Set(thresholds)].filter(
    (t) => limit > 0 && amount >= limit * (t / 100),
  );
}
