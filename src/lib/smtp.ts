import { z } from "zod";

export const smtpInput = z.object({
  enabled: z.boolean(),
  pinLoginEnabled: z.boolean().optional(),
  host: z.string().trim().min(1).max(253)
    .regex(/^[a-zA-Z0-9]+(?:[.-][a-zA-Z0-9]+)*$/, "Informe apenas o endereço do servidor SMTP."),
  port: z.number().int().min(1).max(65535),
  security: z.enum(["tls", "starttls"]),
  username: z.string().trim().max(320),
  password: z.string().max(4096).optional(),
  fromEmail: z.email().max(254),
  replyTo: z.union([z.literal(""), z.email().max(254)]),
});

export type SmtpInput = z.infer<typeof smtpInput>;
export type SmtpView = Omit<SmtpInput, "password" | "pinLoginEnabled"> & {
  hasPassword: boolean;
  pinLoginEnabled: boolean;
};
