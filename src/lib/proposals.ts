import type { ProposalIssuer } from "./proposal-issuer";
import { z } from "zod";

export const proposalWhatsAppMessageLimit = 750;

const maxMoney = 2147483647;
export const productInput = z.object({
  name: z.string().trim().min(1).max(180),
  description: z.string().trim().max(1200).default(""),
  unitCents: z.number().int().min(0).max(maxMoney),
});
export const proposalItem = productInput.extend({
  productId: z.uuid().nullable().default(null),
  quantity: z.number().int().min(1).max(100000),
});
export const fields = {
  cpfCnpj: "CPF/CNPJ",
  phone: "WhatsApp",
  email: "E-mail",
  address: "Endereço",
  website: "Site",
} as const;
export type Field = keyof typeof fields;
export const paymentMethods = {
  PIX: "Pix",
  BOLETO: "Boleto",
  CREDIT_CARD: "Cartão de crédito",
} as const;
export const statuses = {
  draft: "Rascunho",
  published: "Publicada",
  accepted: "Aceita",
} as const;
export const proposalInput = z
  .object({
    agroPropertyId: z.uuid().optional(),
    title: z.string().trim().min(1).max(180),
    contactId: z.string().trim().min(1).max(150),
    leadId: z.string().trim().min(1).max(150).optional(),
    billingType: z.enum(["PIX", "BOLETO", "CREDIT_CARD"]),
    validUntil: z.iso.date(),
    dueDate: z.iso.date(),
    description: z.string().trim().max(8000).default(""),
    deliveryTerms: z.string().trim().max(3000).default(""),
    terms: z.string().trim().max(5000).default(""),
    visibleFields: z
      .array(z.enum(["cpfCnpj", "phone", "email", "address", "website"]))
      .max(5),
    items: z.array(proposalItem).min(1).max(100),
  })
  .refine((v) => v.validUntil <= v.dueDate, {
    message: "O vencimento deve ser igual ou posterior à validade.",
    path: ["dueDate"],
  })
  .refine((v) => total(v.items) > 0 && total(v.items) <= maxMoney, {
    message: "Confira o valor total da proposta.",
    path: ["items"],
  });
export type Product = z.infer<typeof productInput> & { id: string };
export type ProposalInput = z.infer<typeof proposalInput>;
export type Item = z.infer<typeof proposalItem>;
export type ProposalDeal = {
  id: string;
  title: string;
  service: string | null;
  stage: string;
  funnel: string;
  amountCents: number | null;
  currency: string | null;
  cycle: "once" | "monthly";
};
export type ProposalLink = {
  leadId?: string | null;
  dealTitle?: string | null;
  dealCycle?: ProposalDeal["cycle"] | null;
};
export type Summary = ProposalLink & {
  id: string;
  title: string;
  contactId: string;
  customerName: string;
  status: keyof typeof statuses;
  totalCents: number;
  dueDate: string;
  validUntil: string;
  updatedAt: string;
};
export type Document = Omit<ProposalInput, "contactId" | "visibleFields" | "leadId"> & {
  customer: { name: string } & Partial<Record<Field, string>>;
  id: string;
  status: Summary["status"];
  totalCents: number;
  issuer: string;
  issuerProfile?: ProposalIssuer;
};
export function total(items: Item[]): number {
  return items.reduce((sum, i) => sum + i.unitCents * i.quantity, 0);
}
export const brl = (cents: number) =>
  (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const localDate = (iso: string) => iso.split("-").reverse().join("/");
