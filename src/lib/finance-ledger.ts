export const financeStates = {
  open: "Em aberto",
  overdue: "Em atraso",
  received: "Recebida",
  confirmed: "A compensar",
  cancelled: "Cancelada",
  refunded: "Estornada",
  preparing: "Em preparação",
  failed: "Falhou",
  review: "Em análise",
};
export type FinanceState = keyof typeof financeStates;
export interface FinanceRow {
  id: string;
  title: string;
  name: string;
  due: string;
  cents: number;
  kind: "Avulsa" | "Recorrente";
  origin: "CRM" | "Proposta" | "Asaas" | "Cardápio";
  orderUrl?: string;
  orderLabel?: string;
  proposalUrl?: string | null;
  method?: string | null;
  receivedOn?: string;
  state: FinanceState;
  invoice: string | null;
  lead: string | null;
  subscription: string | null;
}
export function financeState(
  status: string | null,
  due: string,
  today: string,
  creation = "ready",
): FinanceState {
  if (status === "REFUNDED") return "refunded";
  if (status === "DELETED") return "cancelled";
  if (creation === "rejected") return "failed";
  if (creation !== "ready") return "preparing";
  if (
    ["RECEIVED", "RECEIVED_IN_CASH", "DUNNING_RECEIVED"].includes(status || "")
  )
    return "received";
  if (status === "CONFIRMED") return "confirmed";
  if (status === "OVERDUE" || status === "DUNNING_REQUESTED") return "overdue";
  if (status === "PENDING") return due < today ? "overdue" : "open";
  return "review";
}
export function withinDuePeriod(due: string, today: string, period: string) {
  if (period === "all") return true;
  const days = (Date.parse(due) - Date.parse(today)) / 86400000;
  if (period === "today") return days === 0;
  return days >= 0 && days < Number(period);
}
