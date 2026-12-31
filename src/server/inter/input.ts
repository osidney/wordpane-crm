import { z } from "zod";
import { validInterDocument } from "./client";
import type { InterPayer } from "@/lib/inter";
const line = (max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .regex(/^[^\p{Cc}]*$/u);
const digits = z
  .string()
  .max(30)
  .regex(/^[\d. /-]+$/)
  .transform((v) => v.replace(/\D/g, ""));
export const chargeInput = z.object({
  requestId: z.uuid(),
  environment: z.enum(["sandbox", "production"]),
  description: line(78),
  dueDate: z.iso.date(),
  amountCents: z.int().min(250).max(2147483647),
  payer: z.object({
    contactId: line(128),
    name: line(100, 2),
    document: digits.refine(validInterDocument),
    phone: z.string().max(25).nullable().default(null),
    email: z.union([z.email().max(120), z.literal(""), z.null()]).default(null),
    zip: digits.pipe(z.string().length(8)),
    address: line(90),
    number: line(10),
    complement: line(30, 0).default(""),
    district: line(60),
    city: line(60),
    state: z
      .string()
      .toUpperCase()
      .regex(/^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/),
  }),
});
export function bankPayer(p: InterPayer) {
  return {
    name: p.name,
    cpfCnpj: p.document,
    street: p.address,
    number: p.number,
    district: p.district,
    city: p.city,
    state: p.state,
    zipCode: p.zip,
    complement: p.complement || undefined,
    email: p.email || undefined,
  };
}
