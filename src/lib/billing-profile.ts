import { z } from "zod";
const digits = (pattern: RegExp) =>
  z
    .string()
    .max(30)
    .regex(/^[\d()+ ./-]+$/)
    .transform((v) => v.replace(/\D/g, ""))
    .pipe(z.string().regex(pattern));
const line = z.string().trim().min(1).max(150);
export const billingDetails = z.object({
  name: line.min(2),
  cpfCnpj: digits(/^(?:\d{11}|\d{14})$/),
  email: z.string().trim().email().max(254),
  phone: digits(/^\d{10,15}$/),
  postalCode: digits(/^\d{8}$/),
  address: line,
  addressNumber: line.max(20),
  complement: z.string().trim().max(100),
  province: line,
  city: line,
  state: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$/,
    ),
});
export type BillingDetails = z.infer<typeof billingDetails>;
