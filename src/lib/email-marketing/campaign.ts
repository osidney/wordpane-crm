import { z } from "zod";
import { emailBlocksSchema, validateEmailContent, emailLinks, type EmailBlock } from "./blocks";

const line = (n: number) =>
  z
    .string()
    .trim()
    .max(n)
    .regex(/^[^\r\n]*$/);
export const settingsSchema = z.object({
  sender: line(100).min(1),
  replyTo: z.union([z.literal(""), z.email().max(254)]),
  dailyLimit: z.number().int().min(1).max(100000),
  intervalDays: z.number().int().min(0).max(365),
  enabled: z.boolean(),
});
export type MailSettings = z.infer<typeof settingsSchema> & {
  fromEmail: string;
  smtp: boolean;
  callback: boolean;
  selector: string;
  dedicated: boolean;
  systemEmail: string;
};
export const specSchema = z.object({
  name: line(100).min(1),
  listId: z.string().max(120).nullable(),
  preheader: line(124),
  subjects: z.tuple([line(100), line(100), line(100)]),
  versions: z.tuple([emailBlocksSchema, emailBlocksSchema, emailBlocksSchema]),
  mode: z.enum(["subject", "content", "none"]),
  metric: z.enum(["clicks", "opens", "sales"]),
  split: z.number().int().min(3).max(90),
  hours: z.union([z.literal(4), z.literal(12), z.literal(24), z.literal(48), z.literal(72)]),
});
export type Spec = z.infer<typeof specSchema>;
export type CampaignState =
  "draft" | "scheduled" | "testing" | "running" | "paused" | "review" | "completed" | "journey";
export type Campaign = {
  id: string;
  name: string;
  state: CampaignState;
  revision: number;
  scheduledAt: string | null;
  updatedAt: string;
  decisionAt: string | null;
  winner: number | null;
  mode: Spec["mode"];
  metric: Spec["metric"];
  hours: number;
  subjects: string[];
  listName: string | null;
};
export type Stats = {
  total: number;
  sent: number;
  accepted: number;
  delivered: number;
  opens: number;
  clicks: number;
  unsubs: number;
  bounces: number;
  complaints: number;
  skipped: number;
  failed: number;
  unknown: number;
  pending: number;
  deals: number;
  sales: number;
  cents: number;
};
export type Sale = {
  campaignId: string;
  leadId: string;
  contact: string;
  product: string;
  won: string | null;
  click: string;
  sent: string;
  created: string;
  variant: number;
  cents: number | null;
};
export type Report = {
  campaign: Campaign;
  stats: Stats;
  variants: Stats[];
  sales: Sale[];
  links: { url: string; clicks: number }[];
  days: { date: string; clicks: number; opens: number }[];
};
export function blankSpec(name: string, blocks: EmailBlock[] = []): Spec {
  return {
    name,
    preheader: "",
    listId: null,
    subjects: ["", "", ""],
    versions: [blocks, [], []],
    mode: "none",
    split: 30,
    metric: "clicks",
    hours: 24,
  };
}
export function version(spec: Spec, i: number) {
  return {
    subject: spec.subjects[spec.mode === "subject" ? i : 0] || "",
    blocks: spec.versions[spec.mode === "content" ? i : 0] || [],
  };
}
export function distribution(count: number, spec: Pick<Spec, "mode" | "split">) {
  const each = spec.mode === "none" ? 0 : Math.floor((count * spec.split) / 300);
  return { each, total: each * 3, remaining: count - each * 3 };
}
export function issues(spec: Spec, count: number) {
  const errors: string[] = [];
  const test = spec.mode !== "none";
  if (!count) errors.push("Escolha uma lista com destinatários autorizados.");
  if (test && !distribution(count, spec).each) errors.push("Amplie a amostra para alcançar as três versões.");
  if (
    !spec.subjects[0].trim() ||
    (spec.mode === "subject" &&
      (!spec.subjects.every((x) => x.trim()) ||
        new Set(spec.subjects.map((x) => x.trim().toLowerCase())).size !== 3))
  )
    errors.push("Preencha os assuntos sem repetições.");
  const variants = spec.mode === "content" ? spec.versions : [spec.versions[0]];
  if (variants.length === 3 && new Set(variants.map((x) => JSON.stringify(x))).size !== 3)
    errors.push("Diferencie o conteúdo das três versões.");
  for (const blocks of variants) {
    const error = validateEmailContent(blocks);
    if (error) errors.push(error);
    if (test && spec.metric !== "opens" && !emailLinks(blocks).length)
      errors.push("Inclua um link rastreável em cada versão.");
  }
  return [...new Set(errors)];
}
export function chooseWinner(
  rows: Pick<Stats, "accepted" | "opens" | "clicks" | "sales">[],
  metric: Spec["metric"],
) {
  if (rows.length !== 3 || rows.some((x) => x.accepted < 100)) return null;
  const rates = rows.map((row) => row[metric] / row.accepted);
  const high = Math.max(...rates);
  return high > 0 && rates.filter((x) => x === high).length === 1 ? rates.indexOf(high) : null;
}
export const stateNames: Record<CampaignState, string> = {
  draft: "Rascunho",
  scheduled: "Agendada",
  running: "Em envio",
  testing: "Teste A/B/C",
  review: "Escolher versão",
  paused: "Pausada",
  completed: "Concluída",
  journey: "Automação",
};
export const metrics = { opens: "Aberturas estimadas", clicks: "Cliques únicos", sales: "Compras" };
