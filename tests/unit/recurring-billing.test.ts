import { expect, it } from "vitest";
import { recurringMetrics } from "@/lib/recurring-billing";
it("normaliza ciclos em centavos e conta clientes distintos com assinatura ativa", () => {
  const item = {
    status: "ACTIVE",
    customer: "a",
    cycle: "MONTHLY",
    value: 100,
  } as const;
  expect(
    recurringMetrics([
      item,
      { ...item, cycle: "YEARLY", value: 599.99 },
      { ...item, deleted: true },
      { ...item, status: "INACTIVE" },
    ]),
  ).toEqual({ mrr: 15000, arr: 179999, customers: 1, active: 2 });
  expect(
    recurringMetrics([
      { ...item, cycle: "WEEKLY", value: 10 },
      { ...item, cycle: "BIWEEKLY", value: 20 },
    ]).arr,
  ).toBe(104000);
});
