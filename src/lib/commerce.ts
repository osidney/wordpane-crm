import { z } from "zod";

export class CommerceError extends Error {}
export const cycleLabels = {
  once: "Pagamento único",
  monthly: "Mensal",
  quarterly: "Trimestral",
  semiannual: "Semestral",
  yearly: "Anual",
};
export const stateLabels = {
  requested: "Em análise",
  pending: "Aguardando aceite",
  accepted: "Aceito",
  active: "Ativo",
  cancelled: "Cancelado",
  ended: "Encerrado",
};
export const variables = [
  "cliente.nome",
  "cliente.documento",
  "cliente.endereco",
  "empresa.razao_social",
  "servico.nome",
  "plano.valor",
  "contrato.inicio",
  "contrato.fim",
  "contrato.fidelidade",
  "contrato.reajuste",
  "cobranca.periodicidade",
  "cobranca.vencimento",
] as const;
const line = z.string().trim().max(200);
const money = z.number().int().min(0).max(999999999);
const months = z.number().int().min(0).max(120);
export const planSchema = z
  .object({
    name: line.min(1),
    description: z.string().trim().max(3000),
    category: line,
    icon: line.max(12),
    benefits: z.string().trim().max(3000),
    price: money,
    setup: money,
    cycle: z.enum(["once", "monthly", "quarterly", "semiannual", "yearly"]),
    term: months.min(1),
    minimum: months,
    autoRenew: z.boolean(),
    featured: z.boolean(),
    cancellation: z.string().trim().max(2000),
    adjustment: line,
    mode: z.enum(["direct", "approval", "quote"]),
    templateId: line,
    fiscalCode: line,
    fiscalProvider: z.enum(["asaas", "notaas", "nacional"]),
    fiscalDescription: line,
    fiscalRule: z.enum(["manual", "payment", "service"]),
    fiscalReview: z.boolean(),
    automatic: z.boolean(),
    createTask: z.boolean(),
    createLead: z.boolean(),
    welcome: z.boolean(),
    trialDays: z.number().int().min(0).max(365),
    discount: z.number().int().min(0).max(99),
  })
  .strict()
  .refine((p) => p.minimum <= p.term, {
    message: "A permanência não pode exceder a vigência.",
  })
  .refine((p) => p.trialDays < 31 * p.term, {
    message: "O período de teste precisa terminar dentro da vigência.",
  })
  .refine((p) => p.mode === "quote" || p.price > 0, {
    message: "Informe o preço do plano.",
  });
export type PlanData = z.infer<typeof planSchema>;
export type Plan = { id: string; data: PlanData; published: boolean };
export type Contract = {
  id: string;
  plan_id: string;
  external_id: string | null;
  parent_id: string | null;
  is_renewal: boolean;
  state: keyof typeof stateLabels;
  starts_on: string;
  ends_on: string;
  minimum_until: string;
  accepted_at: string | null;
  created_at: string;
  body: string;
  body_hash: string;
  snapshot: PlanData;
};
export type Model = {
  id: string;
  name: string;
  body: string;
  revision: number;
};
export const emptyPlan: PlanData = {
  name: "",
  description: "",
  category: "",
  benefits: "",
  icon: "",
  price: 0,
  setup: 0,
  cycle: "monthly",
  term: 12,
  minimum: 0,
  autoRenew: false,
  featured: false,
  cancellation: "",
  adjustment: "",
  mode: "approval",
  templateId: "",
  fiscalCode: "",
  fiscalDescription: "",
  fiscalProvider: "asaas",
  fiscalRule: "manual",
  fiscalReview: true,
  automatic: false,
  createTask: false,
  createLead: false,
  welcome: false,
  trialDays: 0,
  discount: 0,
};
export function trialEnd(start: string, days: number) {
  const d = new Date(start + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function minimumTotal(
  p: PlanData,
  start = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date()),
) {
  if (p.cycle === "once") return p.price + p.setup;
  const first = trialEnd(start, p.trialDays),
    end = addMonths(start, p.minimum);
  const step = { monthly: 1, quarterly: 3, semiannual: 6, yearly: 12 }[p.cycle];
  let cycles = 1;
  while (cycles < 120 && addMonths(first, cycles * step) < end) cycles++;
  return p.price * cycles + p.setup;
}
export function addMonths(start: string, months: number) {
  const date = new Date(start + "T00:00:00Z");
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const limit = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0),
  ).getUTCDate();
  date.setUTCDate(Math.min(day, limit));
  return date.toISOString().slice(0, 10);
}
export const amount = (cents: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    cents / 100,
  );
export const localDay = (day: string) =>
  day.slice(0, 10).split("-").reverse().join("/");
export function fillModel(
  template: string,
  values: Record<(typeof variables)[number], string>,
) {
  if (template.replace(/\{\{[\w.]+\}\}/g, "").match(/\{\{|\}\}/))
    throw new CommerceError("Confira as variáveis do contrato.");
  return template.replace(
    /\{\{([\w.]+)\}\}/g,
    (_, key: (typeof variables)[number]) => {
      if (!variables.includes(key))
        throw new CommerceError("Variável desconhecida: " + key);
      if (!values[key])
        throw new CommerceError(
          "Complete o cadastro para preencher " + key + ".",
        );
      return values[key];
    },
  );
}
export const standardText =
  "A contratada prestará os serviços descritos neste documento durante a vigência acordada. Alterações de escopo e preço dependem de concordância das partes. As solicitações de suporte e cancelamento podem ser registradas na área do cliente.";
