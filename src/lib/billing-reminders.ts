import { z } from "zod";
const phase = z.object({
  enabled: z.boolean(),
  days: z.number().int().min(1).max(30),
  text: z.string().trim().min(1).max(1000),
});
export const reminderSettings = z
  .object({
    hour: z.number().int().min(0).max(23),
    before: phase,
    after: phase,
    oneOffEnabled: z.boolean().default(true),
    recurringEnabled: z.boolean().default(false),
    recurringSender: z.string().trim().max(160).default(""),
  })
  .refine((rule) => !rule.recurringEnabled || rule.recurringSender.length > 0, {
    path: ["recurringSender"],
    message: "Escolha uma conexão de WhatsApp para as assinaturas.",
  });
export type ReminderSettings = z.infer<typeof reminderSettings>;
export const reminderDefaults: ReminderSettings = {
  hour: 10,
  oneOffEnabled: true,
  recurringEnabled: false,
  recurringSender: "",
  before: {
    enabled: false,
    days: 1,
    text: "Olá! Sua fatura vence em breve. Seguem os dados para pagamento.",
  },
  after: {
    enabled: false,
    days: 2,
    text: "Olá! A fatura abaixo continua em aberto. Precisa de ajuda com o pagamento?",
  },
};
