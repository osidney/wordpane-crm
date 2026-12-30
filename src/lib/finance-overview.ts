import type { FinanceRow } from "./finance-ledger";

export const chargeOrigins = ["Assinatura", "Proposta", "Direta", "Cardápio"] as const;

export function chargeOrigin(row: FinanceRow): (typeof chargeOrigins)[number] {
  if (row.origin === "Cardápio" || row.origin === "Proposta") return row.origin;
  return row.kind === "Recorrente" ? "Assinatura" : "Direta";
}

export function financeTotals(rows: FinanceRow[]) {
  const amounts = { all: 0, received: 0, confirmed: 0, pendentes: 0, overdue: 0 };
  const counts = { ...amounts };
  const add = (key: keyof typeof amounts, cents: number) => {
    amounts[key] += cents;
    counts[key]++;
  };
  for (const row of rows) {
    switch (row.state) {
      case "overdue":
      case "open":
        if (row.state === "overdue") add("overdue", row.cents);
        add("pendentes", row.cents);
        break;
      case "confirmed":
      case "received":
        add(row.state, row.cents);
        break;
      default:
        continue;
    }
    add("all", row.cents);
  }
  return { amounts, counts };
}

// Group by the contractual due date. Historic charges do not always have a settlement date.
export function monthSeries(rows: FinanceRow[], today: string) {
  const [year, month] = today.split("-").map(Number);
  const days = new Date(Date.UTC(year!, month!, 0)).getUTCDate();
  const daily = Array<number>(days).fill(0);
  for (const row of rows) {
    if (row.state !== "received" || row.due.slice(0, 7) !== today.slice(0, 7)) continue;
    const index = Number(row.due.slice(8)) - 1;
    if (index >= 0 && index < days) daily[index] = daily[index]! + row.cents;
  }
  let sum = 0;
  return daily.map((amount) => (sum += amount));
}

export function receivedByOrigin(rows: FinanceRow[]) {
  const totals = new Map<(typeof chargeOrigins)[number], number>(
    chargeOrigins.map((origin) => [origin, 0] as const),
  );
  for (const row of rows) {
    if (row.state === "received") {
      const origin = chargeOrigin(row);
      totals.set(origin, (totals.get(origin) ?? 0) + row.cents);
    }
  }
  return Array.from(totals, ([origin, cents]) => ({ origin, cents }))
    .filter((row) => row.cents > 0)
    .sort((a, b) => b.cents - a.cents);
}
