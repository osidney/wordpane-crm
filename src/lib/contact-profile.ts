import { z } from "zod";
import { birthDate } from "./birthday";
import { normalizeLookupCode } from "./contact-lookup";

export const socialLabels = {
  instagram: "Instagram",
  facebook: "Facebook",
  linkedin: "LinkedIn",
  tiktok: "TikTok",
  youtube: "YouTube",
  x: "X",
} as const;
const line = (length: number) => z.string().trim().max(length).default("");
const email = z
  .union([
    z.literal(""),
    z.string().trim().email("Informe um e-mail válido.").max(254),
  ])
  .default("");
const formatDigits = (value: string) => value.replace(/\D/g, "");
export const contactPhone = z
  .string()
  .trim()
  .regex(/^[+\d\s().-]*$/, "Use um telefone com DDI e DDD.")
  .transform(formatDigits)
  .pipe(
    z.union([
      z.literal(""),
      z
        .string()
        .regex(/^[1-9]\d{6,14}$/, "Use de 7 a 15 dígitos, incluindo o DDI."),
    ]),
  );
const document = z
  .string()
  .trim()
  .regex(/^[A-Za-z\d./ -]*$/, "Informe um CPF ou CNPJ válido.")
  .transform(value => normalizeLookupCode("cnpj", value))
  .pipe(
    z
      .string()
      .regex(
        /^(?:\d{11}|[A-Z0-9]{12}\d{2})?$/,
        "Informe os 11 dígitos do CPF ou os 14 caracteres do CNPJ.",
      ),
  )
  .default("");

export const webLink = z
  .string()
  .trim()
  .max(1000)
  .transform((text, ctx) => {
    if (!text) return "";
    try {
      const url = new URL(
        /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : "https://" + text,
      );
      if (
        ["http:", "https:"].includes(url.protocol) &&
        url.hostname.includes(".") &&
        !url.username &&
        !url.password &&
        !/[\s\\]/.test(text)
      )
        return url.href;
    } catch {
      /* Erro de validação apresentado abaixo. */
    }
    ctx.addIssue({
      code: "custom",
      message: "Informe um endereço válido começando por https://.",
    });
    return z.NEVER;
  });
export const contactProfileSchema = z
  .object({
    customFields:z.record(z.uuid(),z.string().max(500)).refine(x=>Object.keys(x).length<=150).optional(),
    customSource:z.uuid().optional(),
    kind: z.enum(["person", "company"]).default("person"),
    email,
    birthDate: birthDate.nullable().default(null),
    companyName: line(120),
    cpfCnpj: document,
    website: webLink.default(""),
    postalCode: line(16),
    address: line(150),
    addressNumber: line(20),
    complement: line(100),
    province: line(150),
    city: line(150),
    state: line(60),
    country: line(80),
    socials: z
      .partialRecord(
        z.enum(
          Object.keys(socialLabels) as [
            keyof typeof socialLabels,
            ...(keyof typeof socialLabels)[],
          ],
        ),
        webLink,
      )
      .default({}),
    people: z
      .array(
        z.object({
          name: z
            .string()
            .trim()
            .min(1, "Informe o nome do contato adicional.")
            .max(120),
          role: line(100),
          email,
          phone: contactPhone.default(""),
        }),
      )
      .max(40, "Cada empresa pode ter até 40 contatos adicionais.")
      .default([]),
  })
  .superRefine((v, ctx) => {
    if (v.people.length && v.kind !== "company")
      ctx.addIssue({
        code: "custom",
        path: ["people"],
        message: "Os contatos adicionais pertencem a uma empresa.",
      });
    if (v.cpfCnpj && v.cpfCnpj.length !== (v.kind === "company" ? 14 : 11))
      ctx.addIssue({
        code: "custom",
        path: ["cpfCnpj"],
        message:
          v.kind === "company"
            ? "Empresas usam CNPJ com 14 caracteres."
            : "Pessoas físicas usam CPF com 11 dígitos.",
      });
  });
export type ContactProfile = z.infer<typeof contactProfileSchema>;
export const emptyContactProfile = (): ContactProfile =>
  contactProfileSchema.parse({});
export const profileInput = z.object({
  name: z.string().trim().min(1, "Informe o nome.").max(120),
  phone: contactPhone,
  notes: z.string().max(4000),
  aiPaused: z.boolean(),
  profile: contactProfileSchema,
  revision: z.string().length(64),
});
export type ProfileInput = z.infer<typeof profileInput>;
