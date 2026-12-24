export const events = {
  instagram: "Comentário do Instagram vinculado à negociação",
  message: "Mensagem recebida",
  prospect: "Empresa vinculada na prospecção",
  won: "Negociação ganha",
  paid: "Pagamento confirmado",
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
  return label.hex && hexPattern.test(label.hex) ? label.hex : colors[label.color] ?? colors[0]!;
}
export type Label = {
  id: string;
  name: string;
  category: string;
  color: number;
  hex?: string | null;
  count: number;
  won: number;
};
export type Catalog = {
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
