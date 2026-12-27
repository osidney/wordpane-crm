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
  outcomes?: CampaignOutcomes;
  rows: HistoryEntry[];
  more: boolean;
};

export const experimentGoals = {
  replies: "Taxa de resposta",
  sales: "Conversão em vendas",
  revenue: "Receita por contato",
} as const;
export type ExperimentGoal = keyof typeof experimentGoals;
export type VariantOutcome = {
  variant: number;
  sales: number;
  pricedSales: number;
  cents: number;
};
export type CampaignOutcomes = { currency: string; variants: VariantOutcome[] };

export function compareExperiment(groups: VariantStats[], outcomes: CampaignOutcomes | undefined, goal: ExperimentGoal) {
  const metric = outcomes ? goal : "replies";
  const rows = groups.map(group => {
    const sale = outcomes?.variants.find(item => item.variant === group.variant);
    const sales = sale?.sales ?? 0;
    const missing = sales - (sale?.pricedSales ?? 0);
    const cents = sale?.cents ?? 0;
    const value = metric === "replies" ? group.replies : metric === "sales" ? sales : cents;
    const rate = !group.contacted || (metric === "revenue" && missing) ? null : value / group.contacted;
    return { ...group, sales, missing, cents, rate };
  });
  const high = Math.max(0, ...rows.map(row => row.rate ?? 0));
  const leaders = rows.filter(row => row.rate === high);
  const leader = rows.length > 1 && high > 0 && rows.every(row => row.rate !== null) && leaders.length === 1
    ? leaders[0] : undefined;
  return { rows, metric, leader, high };
}
