export type Area = "reviews" | "comments" | "mentions";
export type Entry = {
  authorId?: string;
  id: string;
  author: string;
  picture?: string;
  own?: boolean;
  text: string;
  at: string;
  rating?: number;
  reply?: string;
  url?: string;
  media?: string;
  comment?: string;
  blocked?: boolean;
};
export type Rule = {
  id: string;
  name: string;
  active: boolean;
  keywords: string[];
  reply: string;
};
export type Pick = { id: string; label: string };
export type Network = Pick & { platform: string; profile: string };
export type Business = {
  name: string;
  description: string;
  site: string;
  hours: string[];
  services: string[];
  reviewUrl?: string;
};
export type Feed = {
  items: Entry[];
  next?: string;
  posts?: (Pick & {picture?:string;count?:number})[];
  rules?: Rule[];
  stats?: Pick[];
  business?: Business;
  warning?: string;
  monitor?: boolean;
};
export const commentNetworks = [
  "instagram",
  "facebook",
  "linkedin",
  "threads",
  "youtube",
  "tiktok",
];
export const privateReply = (platform: string) =>
  ["instagram", "facebook"].includes(platform);
export function signal(e: Entry) {
  const value = e.text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (
    (e.rating && e.rating <= 2) ||
    /reclam|demora|pessim|atras|problema|ruim|terrivel|nao recomendo|insatisfeit/.test(
      value,
    )
  )
    return "Atenção";
  if (
    /preco|comprar|quanto custa|valor|orcamento|contrat|interesse/.test(value)
  )
    return "Oportunidade";
  if (
    (e.rating && e.rating >= 4) ||
    /amei|excelente|parabens|otimo|adorei/.test(value)
  )
    return "Positiva";
  return "Revisar";
}
export const areas = {
  reviews: "Reputação digital",
  comments: "Comentários",
  mentions: "Menções",
};
export const weekdays = [
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
] as const;
export const dayNames = [
  "Segunda",
  "Terça",
  "Quarta",
  "Quinta",
  "Sexta",
  "Sábado",
  "Domingo",
];
