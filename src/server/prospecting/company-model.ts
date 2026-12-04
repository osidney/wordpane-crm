import { createHash } from "node:crypto";
import { z } from "zod";

const text = (max: number) => z.string().trim().min(1).max(max);
const url = z.url({ protocol: /^https?$/ }).max(2000);
export const profilesSchema = z
  .array(z.object({ platform: text(50), url }))
  .max(100);
export const evidenceSchema = z
  .array(z.object({ url, label: text(500) }))
  .max(200);
export const peopleSchema = z
  .array(
    z.object({
      name: text(200),
      role: text(200).optional(),
      email: z.email().optional(),
      phone: text(50).optional(),
      url: url.optional(),
    }),
  )
  .max(100);
export const permissionsSchema = z
  .array(
    z.object({
      channel: z.enum(["whatsapp", "email", "instagram"]),
      allowed: z.boolean(),
      destination: text(320),
      source: text(500),
      date: z.iso.datetime({ offset: true }),
    }),
  )
  .max(100);
export const patchSchema = z
  .object({
    name: text(250),
    unit: text(250).nullable(),
    address: text(500).nullable(),
    city: text(180).nullable(),
    state: text(120).nullable(),
    website: url.nullable(),
    email: z.email().max(320).nullable(),
    phone: text(60).nullable(),
    cnpj: z
      .string()
      .regex(/^(?:\d{14}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})$/)
      .nullable(),
    category: text(250).nullable(),
    size: text(120).nullable(),
    people: peopleSchema,
    profiles: profilesSchema,
    evidence: evidenceSchema,
    permissions: permissionsSchema,
    notes: z.string().trim().max(16000).nullable(),
    status: z.enum(["new", "qualified", "discarded"]),
    ownerId: text(200).nullable(),
    nextAction: text(500).nullable(),
    nextDue: z.iso.datetime({ offset: true }).nullable(),
    contactId: text(200).nullable(),
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, "Informe uma alteração.");
export type CompanyPatch = z.infer<typeof patchSchema>;
export const convertSchema = z
  .object({
    stageId: text(200),
    funnelId: text(200),
    ownerId: text(200).optional(),
    contactId: text(200).optional(),
    nextAction: text(500).optional(),
    nextDue: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();
export type Conversion = z.infer<typeof convertSchema>;
export interface DiscoveryItem {
  matchedCompanyId?: string;
  externalId?: string;
  name: string;
  unit?: string;
  address?: string;
  city?: string;
  state?: string;
  website?: string;
  email?: string;
  phone?: string;
  category?: string;
  cnpj?: string;
  size?: string;
  profiles?: z.infer<typeof profilesSchema>;
  evidence?: z.infer<typeof evidenceSchema>;
  people?: z.infer<typeof peopleSchema>;
}
export class CompanyError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
const plain = (value?: string) =>
  (value ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();
export function discoveryKeys(item: DiscoveryItem): string[] {
  const keys: string[] = [];
  const identity = (prefix: string, ...parts: string[]) =>
    keys.push(
      prefix +
        ":" +
        createHash("sha256").update(JSON.stringify(parts)).digest("hex"),
    );
  if (item.externalId) identity("external", item.externalId);
  const tax = item.cnpj?.replace(/\D/g, "");
  if (tax?.length === 14) identity("cnpj", tax);
  const name = plain(item.name);
  if (name && item.address)
    identity(
      "address",
      name,
      plain(item.address),
      plain(item.city),
      plain(item.state),
      plain(item.unit),
    );
  if (name && !item.address && !item.unit && !keys.length) {
    for (const profile of item.profiles ?? [])
      identity(
        "profile",
        name,
        profile.url.toLowerCase().replace(/\/$/, ""),
        plain(item.city),
      );
    if (!keys.length && item.website) {
      try {
        const site = new URL(item.website);
        if (["http:", "https:"].includes(site.protocol))
          identity(
            "web",
            site.hostname.toLowerCase().replace(/^www\./, ""),
            site.pathname.replace(/\/$/, ""),
            plain(item.city),
          );
      } catch {
        /* A página original ainda pode servir como evidência. */
      }
    }
    if (!keys.length && item.email)
      identity("email", name, item.email.toLowerCase(), plain(item.city));
    if (!keys.length && item.evidence?.[0]?.url)
      identity("source", item.evidence[0].url, name, plain(item.city));
  }
  return keys;
}

export function companyPhone(raw?: string | null) {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (!digits) return null;
  if (!raw?.trim().startsWith("+") && [10, 11].includes(digits.length))
    return "55" + digits;
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}
