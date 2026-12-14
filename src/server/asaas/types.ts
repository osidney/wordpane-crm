import { z } from "zod";

export const environments = ["sandbox", "production"] as const;
export type Environment = (typeof environments)[number];
export const methods = {
  PIX: "Pix",
  BOLETO: "Boleto",
  CREDIT_CARD: "Cartão de crédito",
  UNDEFINED: "Cliente escolhe",
} as const;
export type BillingMethod = keyof typeof methods;
export const chargeInput = z.object({
  action: z.literal("create"),
  environment: z.enum(environments),
  amountCents: z.number().int().min(1).max(2147483647),
  description: z.string().trim().min(1).max(500),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine((value) => {
      const date = new Date(value + "T12:00:00Z");
      return (
        Number.isFinite(date.valueOf()) &&
        date.toISOString().slice(0, 10) === value
      );
    }, "Vencimento inválido"),
  billingType: z.enum(["PIX", "BOLETO", "CREDIT_CARD", "UNDEFINED"]),
  customerName: z.string().trim().min(2).max(200),
  cpfCnpj: z.string().regex(/^(?:\d{11}|\d{14})$/, "Informe um CPF ou CNPJ"),
});
export type ChargeInput = z.infer<typeof chargeInput>;
export const actionInput = z.discriminatedUnion("action", [
  chargeInput,
  z.object({ action: z.enum(["removeDraft","cancelPayment"]), chargeId: z.string().uuid() }),
  z.object({ action: z.literal("resume"), selectedCustomer: z.string().min(1).max(100).optional(), chargeId: z.string().uuid() }),
]);
export const settingsInput = z
  .object({
    environment: z.enum(environments),
    apiKey: z.string().trim().min(10).max(4096),
    webhookToken: z
      .string()
      .regex(
        /^\S{32,255}$/,
        "Use um token de 32 a 255 caracteres sem espaços."
      ),
  })
  .refine(
    (s) => s.apiKey !== s.webhookToken,
    "A chave da API e o token do webhook devem ser diferentes."
  );

export function todayInBrazil(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export function formatBRL(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export const paymentButtonLabel = "Pagar agora";

export function paymentSummary(
  c: Pick<
    ChargeInput,
    "description" | "amountCents" | "billingType" | "dueDate"
  >
) {
  return [
    `Cobrança: ${c.description}`,
    `Valor: ${formatBRL(c.amountCents)}`,
    `Pagamento: ${methods[c.billingType]}`,
    `Vencimento: ${c.dueDate.split("-").reverse().join("/")}`,
  ].join("\n");
}

export function invoiceHref(invoice: string | null, localSimulator = false) {
  if (!invoice || !localSimulator) return invoice;
  const match = /^https:\/\/simulador\.asaas\.com(\/i\/pay_local_[\w-]+)$/.exec(
    invoice
  );
  return match ? `http://127.0.0.1:3221${match[1]}` : null;
}

export const offerTerms = chargeInput.pick({
  environment: true,
  amountCents: true,
  description: true,
  dueDate: true,
  billingType: true,
});
export type OfferTerms = z.infer<typeof offerTerms>;
export const savedCharge = offerTerms.extend({
  action: z.literal("saved"),
  profileVersion: z.string().length(64),
});
