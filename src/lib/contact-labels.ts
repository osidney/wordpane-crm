export const events = {
  instagram: "Comentário do Instagram vinculado à negociação",
  message: "Mensagem recebida",
  prospect: "Empresa vinculada na prospecção",
  won: "Negociação ganha",
  paid: "Pagamento confirmado",
  shop: "Produto comprado em loja integrada",
  course: "Acesso individual a curso concedido",
};
export const colors = [
  "#7045b7",
  "#0769a0",
  "#965211",
  "#087053",
  "#ad3867",
  "#465bb2",
  "#4c6275",
  "#a43232",
];
export const hexPattern = /^#[0-9a-f]{6}$/i;
export function labelColor(label: Pick<Label, "hex" | "color">) {
  return label.hex && hexPattern.test(label.hex)
    ? label.hex
    : (colors[label.color] ?? colors[0]!);
}
export type Label = Partial<typeof defaults> & {
  cents?: number;
  id: string;
  name: string;
  category: string;
  color: number;
  hex?: string | null;
  count: number;
  won: number;
};
export type Catalog = {
  insights?: Insights;
  labels: Label[];
  links: Record<string, string[]>;
  edit: boolean;
  admin: boolean;
  sales: boolean;
  rules: {
    id: string;
    event: keyof typeof events;
    label_id: string;
    terms: string[];
    remove: boolean;
    hours: number;
  }[];
  views: { name: string; labels: string[] }[];
};
export function termsFor(input: string) {
  return [
    ...new Set(
      input
        .split(",")
        .map((v) => v.trim().toLowerCase())
        .filter(Boolean),
    ),
  ];
}
export function matchesLabels(ids: string[] | undefined, filter: string[]) {
  return filter.every((id) => ids?.includes(id));
}

export const templates = {
  vip: ["Cliente VIP", "Vendas acumuladas em reais", 5000],
  risk: ["Negociação parada", "Dias sem atividade", 7],
  hot: ["Alta prioridade", "Atividade nos últimos dias", 3],
  inactive: ["Contato inativo", "Dias sem mensagens", 30],
  proposal: ["Proposta em aberto", "Dias desde a criação", 3],
  expired: ["Proposta vencida", "", 0],
  active: ["Contrato ativo", "", 0],
  renewal: ["Renovação próxima", "Dias até o término", 30],
  overdue: ["Pagamento em atraso", "", 0],
  student: ["Aluno sem progresso", "Dias sem progresso", 14],
  graduate: ["Aluno certificado", "", 0],
} as const;
export const defaults = {
  block_campaigns: false,
  human_only: false,
  ai_mode: "manual",
  guidance: "",
  ttl_days: 0,
  apply_team: null as string | null,
  dynamic_kind: "",
  threshold: 0,
  exclusive_group: false,
};
export type Insights = {
  total: number;
  tagged: number;
  deals: number;
  cents: number;
  workflows: number;
  ai: number;
  teams: { id: string; name: string }[];
  trend: { day: string; adds: number; drops: number }[];
  history: {
    actor: string;
    name: string;
    person: string;
    added: boolean;
    created_at: string;
  }[];
  reviews: {
    person: string;
    name: string;
    contact_id: string;
    message_id: string;
    label_id: string;
  }[];
};
