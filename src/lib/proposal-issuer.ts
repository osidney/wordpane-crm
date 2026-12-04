import { z } from "zod";

export const issuerLabels = {
  companyName: "Nome da empresa ou razão social",
  cnpj: "CNPJ",
  address: "Endereço completo",
  email: "E-mail comercial",
  phone: "Telefone comercial",
} as const;

export const issuerSchema = z.object({
  companyName: z.string().trim().min(1, "Informe o nome da empresa.").max(180),
  cnpj: z.string().trim().toUpperCase().regex(/^(?:[A-Z0-9]{12}\d{2}|[A-Z0-9]{2}\.[A-Z0-9]{3}\.[A-Z0-9]{3}\/[A-Z0-9]{4}-\d{2})?$/, "Confira o CNPJ informado."),
  address: z.string().trim().max(400),
  email: z.union([z.literal(""), z.email("Confira o e-mail comercial.").max(254)]),
  phone: z.string().trim().max(40),
});
export type ProposalIssuer = z.infer<typeof issuerSchema>;

export function issuerLines(issuer?: ProposalIssuer) {
  if (!issuer) return [];
  return [
    issuer.cnpj && "CNPJ " + issuer.cnpj,
    issuer.address,
    [issuer.email, issuer.phone].filter(Boolean).join(" · "),
  ].filter(Boolean);
}
