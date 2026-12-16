import { describe, it, expect } from "vitest";
import { financeStates, financeState, withinDuePeriod } from "@/lib/finance-ledger";
describe("Financeiro", () => {
  const today = "2026-12-04";
  it("separa vencimentos, recebimentos e compensação", () => {
    expect(financeState("PENDING", today, today)).toBe("open");
    expect(financeState("PENDING", "2026-12-03", today)).toBe("overdue");
    expect(financeState("CONFIRMED", "2026-12-03", today)).toBe("confirmed");
    expect(financeState("RECEIVED_IN_CASH", "2026-12-03", today)).toBe(
      "received",
    );
    expect(financeState("DELETED", today, today)).toBe("cancelled");
    expect(financeState(null, today, today, "requested")).toBe("preparing");
  });
  it("distingue cancelamento, estorno e estados sem confirmação", () => {
    expect(financeStates[financeState("DELETED", today, today)]).toBe("Cancelada");
    expect(financeStates[financeState("REFUNDED", today, today)]).toBe("Estornada");
    for (const status of [null, "REFUND_REQUESTED", "UNKNOWN"]) {
      expect(financeState(status, today, today)).toBe("review");
    }
  });
  it("inclui hoje e respeita o limite do período mesmo na virada do ano", () => {
    expect(withinDuePeriod(today, today, "today")).toBe(true);
    expect(withinDuePeriod("2026-12-10", today, "7")).toBe(true);
    expect(withinDuePeriod("2026-12-11", today, "7")).toBe(false);
    expect(withinDuePeriod("2027-01-02", today, "30")).toBe(true);
    expect(withinDuePeriod("2026-12-03", today, "15")).toBe(false);
  });
});
