import { formatMoneyCents } from "@/lib/money";

export type Deal = {
  id: string; title: string; service: string | null; stage: string; kind: "won" | "lost" | "open";
  cycle: "once" | "monthly"; amount: number | null; currency: string | null;
  owner: string | null; created: Date; state: "active" | "paused" | "ended"; shared: boolean;
};

export const serviceStates = { active: "Ativo", paused: "Pausado", ended: "Encerrado" };

export function serviceTotals(deals: Deal[]) {
  const won = deals.filter(d => d.kind === "won");
  const open = deals.filter(d => d.kind === "open");
  return {
    won, open,
    once: won.filter(d => d.cycle === "once"),
    active: won.filter(d => d.state === "active"),
    monthly: won.filter(d => d.cycle === "monthly" && d.state === "active"),
    possibleMonthly: open.filter(d => d.cycle === "monthly"),
    possibleOnce: open.filter(d => d.cycle === "once"),
  };
}

// Nunca agregar moedas nem misturar o valor recorrente com o de implantação.
export function dealSum(rows: Pick<Deal,"currency"|"amount">[]) {
  const groups = new Map<string, number>();
  for (const { currency, amount } of rows) {
    if (amount !== null && currency) groups.set(currency, (groups.get(currency) ?? 0) + amount);
  }
  return Array.from(groups, ([currency,cents]) => formatMoneyCents(cents,currency)).join(" · ") || "—";
}
export function dealLabel(d: Deal) {
  return d.kind === "won" && d.service ? d.service : d.title;
}
export function dealValue(d: Deal) {
  return d.amount === null || !d.currency ? "A definir" : dealSum([d]) + (d.cycle === "monthly" ? " /mês" : "");
}
export function servicePath(contact: string, deal?: string, tab?: string) {
  const q = new URLSearchParams({contato:contact});
  if (deal) q.set("negocio",deal);
  if (tab) q.set("aba",tab);
  return "/contatos/servicos?" + q;
}
