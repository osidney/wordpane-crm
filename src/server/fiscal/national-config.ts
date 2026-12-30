import { z } from "zod";
import { validCnpj } from "@/lib/contact-lookup";
import { fiscalCities } from "@/lib/fiscal-cities";

export const nationalIssuer = z
  .object({
    cnpj: z
      .string()
      .regex(/^\d{14}$/)
      .refine(validCnpj),
    municipality: z
      .string()
      .regex(/^\d{7}$/)
      .refine((v) => Object.hasOwn(fiscalCities, v)),
    registration: z
      .string()
      .trim()
      .regex(/^[\p{L}\p{N}.\/-]{1,15}$/u)
      .optional(),
    series: z
      .string()
      .regex(/^\d{1,5}$/)
      .refine((s) => Number(s) > 0 && Number(s) < 50000)
      .transform((s) => s.padStart(5, "0")),
    regime: z.enum(["mei", "simples"]),
    municipalCode: z
      .string()
      .regex(/^\d{3}$/)
      .optional(),
    totalRate: z
      .number()
      .min(0)
      .max(99.99)
      .refine((v) => Number(v.toFixed(2)) === v)
      .optional(),
  })
  .strict()
  .refine((v) =>
    v.regime === "mei"
      ? !v.municipalCode && v.totalRate === undefined
      : v.totalRate !== undefined,
  );

export function readIssuer(input: FormData) {
  const read = (name: string) => String(input.get(name) ?? "").trim();
  const rate = read("totalRate").replace(",", ".");
  return nationalIssuer.safeParse({
    cnpj: read("cnpj").replace(/[.\s/-]/g, ""),
    municipality: read("municipality"),
    registration: read("registration") || undefined,
    series: read("series"),
    regime: read("regime"),
    municipalCode: read("municipalCode") || undefined,
    totalRate: !rate
      ? undefined
      : /^\d{1,2}(\.\d{1,2})?$/.test(rate)
        ? Number(rate)
        : NaN,
  });
}
