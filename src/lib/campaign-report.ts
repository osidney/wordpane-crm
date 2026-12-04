export const historyFilters = {
  all: "Todas as situações",
  pending: "Na fila",
  sending: "Em envio",
  sent: "Envio aceito",
  delivered: "Entregue",
  read: "Leitura confirmada",
  failed: "Falha confirmada",
  uncertain: "Envio sem confirmação",
  skipped: "Envio dispensado",
  replied: "Respondeu",
} as const;
export type HistoryFilter = keyof typeof historyFilters;
export function variantName(variant: number) {
  return "Variação " + String.fromCharCode(64 + variant);
}

export type VariantStats = {
  variant: number;
  recipients: number;
  contacted: number;
  sent: number;
  delivered: number;
  seen: number;
  failed: number;
  uncertain: number;
  replies: number;
};
export type HistoryEntry = {
  id: string;
  name: string;
  phone: string;
  step: number;
  variant: number;
  disposition: HistoryFilter;
  due: string;
  sent: string | null;
  claimed: string | null;
  replied: string | null;
  detail: string | null;
  excerpt: string | null;
  format: string | null;
  conversation_id: string | null;
};
export type ReportData = {
  variants: VariantStats[];
  rows: HistoryEntry[];
  more: boolean;
};
