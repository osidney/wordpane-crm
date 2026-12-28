import { isIP } from "node:net";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import {
  companyPhone,
  peopleSchema,
  profilesSchema,
  type DiscoveryItem,
} from "./company-model";
import { enrichmentSource as source } from "./apify-actors";

export const field = z.enum([
  "website",
  "phone",
  "email",
  "whatsapp",
  "cnpj",
  "profiles",
  "people",
  "category",
  "address",
  "size",
]);
export type EnrichmentField = z.infer<typeof field>;
export interface EnrichmentCandidate
  extends Omit<DiscoveryItem, "name" | "evidence"> {
  name?: string;
  whatsapp?: string;
  source: string;
  sourceUrl: string;
  evidence?: Partial<Record<EnrichmentField, string>>;
}
export const enrichmentInput = z
  .object({
    requestId: z.uuid(),
    companyIds: z.array(z.uuid()).min(1).max(25),
    consent: z.literal(true),
    fields: z.array(field).min(1).max(10),
    sources: z.array(source).min(1).max(7),
    approvedChargeUsd: z.number().min(0.01).max(10).multipleOf(0.01),
  })
  .strict();
export const reviewInput = z
  .object({
    id: z.uuid(),
    decisions: z
      .array(z.object({ id: z.uuid(), action: z.enum(["accept", "reject"]) }))
      .min(1)
      .max(100),
  })
  .strict();
export type EnrichmentInput = z.infer<typeof enrichmentInput>;
export type ReviewInput = z.infer<typeof reviewInput>;
function publicURL(raw?: string) {
  if (!raw || raw.length > 2000) return;
  try {
    const url = new URL(raw),
      host = url.hostname;
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.port ||
      !host.includes(".") ||
      isIP(host.replace(/^\[|\]$/g, "")) ||
      /\.(local|internal|localhost|test|invalid|example|onion)$/.test(host)
    )
      return;
    return url;
  } catch {
    return;
  }
}
const normalized = (value?: string | null) =>
  (value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\d]+/gu, " ")
    .trim();
const host = (url?: string) => publicURL(url)?.hostname.replace(/^www\./, "");
const canonicalProfile = (url?: string) =>
  publicURL(url)
    ?.href.split(/[?#]/)[0]
    ?.replace(/\/$/, "")
    .replace("://www.", "://")
    .toLowerCase();
function officialHost(url?: string) {
  const h = host(url);
  return h &&
    !/(^|\.)(google\.[a-z.]+|goo\.gl|facebook\.com|instagram\.com|linkedin\.com|tiktok\.com|youtube\.com|wa\.me|whatsapp\.com|linktr\.ee|sites\.google\.com|wixsite\.com|wordpress\.com|github\.io|blogspot\.com)$/.test(
      h,
    )
    ? h
    : undefined;
}
function taxId(raw?: string) {
  const n = raw?.replace(/\D/g, "");
  if (!n || !/^\d{14}$/.test(n) || /^(\d)\1+$/.test(n)) return;
  for (let len = 12; len <= 13; len++) {
    let sum = 0;
    for (let i = 0; i < len; i++)
      sum += Number(n[i]) * (((len - i - 1) % 8) + 2);
    if (Number(n[len]) !== (sum % 11 < 2 ? 0 : 11 - (sum % 11))) return;
  }
  return n;
}
function whatsappNumber(raw?: string) {
  const url = publicURL(raw);
  if (!url) return;
  const phone =
    url.hostname === "wa.me"
      ? url.pathname.slice(1)
      : /^(api\.|www\.)?whatsapp\.com$/.test(url.hostname) &&
          /^\/send\/?$/.test(url.pathname)
        ? url.searchParams.get("phone")
        : null;
  return phone && /^\+?[1-9]\d{7,14}$/.test(phone)
    ? phone.replace("+", "")
    : undefined;
}
type CompanyRecord = Partial<
  Record<
    | Exclude<EnrichmentField, "people" | "profiles">
    | "unit"
    | "name"
    | "city"
    | "state",
    string
  >
> & {
  profiles?: { url: string; platform?: string }[];
  people?: { name: string; role?: string; url?: string }[];
  edited_fields?: string[];
};
type ListEntry = { url?: string; name?: string; role?: string };
function listKey(field: EnrichmentField, item: ListEntry) {
  return field === "profiles"
    ? canonicalProfile(item.url)
    : normalized(item.name) + "|" + normalized(item.role);
}
export function addedListEntries(
  field: EnrichmentField,
  existing: ListEntry[],
  incoming: ListEntry[],
) {
  const keys = new Set(existing.map((p) => listKey(field, p)));
  return incoming.filter((p) => {
    const key = listKey(field, p);
    if (!key || keys.has(key)) return false;
    keys.add(key);
    return true;
  });
}
function sameValue(key: EnrichmentField, value: unknown, saved: unknown) {
  if (typeof saved === "string" && typeof value === "string") {
    if (key === "website") return publicURL(saved)?.href === value;
    if (key === "phone" || key === "whatsapp")
      return companyPhone(saved) === value;
    if (key === "cnpj") return taxId(saved) === value;
    if (key === "email") return saved.trim().toLowerCase() === value;
  }
  return isDeepStrictEqual(value, saved);
}
type Suggestion = {
  field: EnrichmentField;
  value: unknown;
  source: string;
  sourceUrl: string;
  strong: boolean;
  reason: string;
};
function matches(
  company: CompanyRecord,
  item: EnrichmentCandidate,
  shared: boolean,
) {
  const a = taxId(company.cnpj),
    b = taxId(item.cnpj);
  if (a && b && a !== b) return;
  for (const k of ["city", "state", "unit"] as const)
    if (company[k] && item[k] && normalized(company[k]) !== normalized(item[k]))
      return;
  if (a && a === b) return "strong";
  const site = officialHost(company.website);
  const exactSite =
    site &&
    (site === officialHost(item.website) ||
      site === officialHost(item.sourceUrl));
  const profiles = new Set(
    (company.profiles ?? [])
      .map((p: { url: string }) => canonicalProfile(p.url))
      .filter(Boolean),
  );
  const exactProfile = [
    item.sourceUrl,
    ...(item.profiles ?? []).map((p) => p.url),
  ].some((v) => profiles.has(canonicalProfile(v) ?? ""));
  const sameName =
    !!item.name && normalized(company.name) === normalized(item.name);
  if (exactSite || exactProfile)
    return shared ||
      (company.address &&
        item.address &&
        normalized(company.address) !== normalized(item.address))
      ? "weak"
      : "strong";
  if (
    sameName &&
    item.address &&
    normalized(company.address) === normalized(item.address)
  )
    return shared ? "weak" : "strong";
  if (sameName) return "weak";
}
function cleanValue(k: EnrichmentField, c: EnrichmentCandidate) {
  switch (k) {
    case "website":
      return officialHost(c.website) ? publicURL(c.website)?.href : undefined;
    case "phone":
      return companyPhone(c.phone) ?? undefined;
    case "email":
      return z.email().max(320).safeParse(c.email?.trim().toLowerCase()).data;
    case "whatsapp":
      return whatsappNumber(c.whatsapp);
    case "cnpj":
      return taxId(c.cnpj);
    case "people": {
      const people = peopleSchema
        .safeParse(c.people)
        .data?.filter((p) => p.url && publicURL(p.url));
      return people?.length ? people : undefined;
    }
    case "profiles": {
      const profiles = profilesSchema
        .safeParse(c.profiles)
        .data?.filter((p) => !!publicURL(p.url));
      return profiles?.length ? profiles : undefined;
    }
    default:
      return (
        c[k]
          ?.trim()
          .slice(0, k === "address" ? 500 : k === "size" ? 120 : 250) ||
        undefined
      );
  }
}
export function enrichmentSuggestions(
  company: CompanyRecord,
  items: EnrichmentCandidate[],
  fields: EnrichmentField[],
  sources: string[],
  shared: boolean,
) {
  const found: Suggestion[] = [];
  for (const item of items) {
    if (!sources.includes(item.source) || !publicURL(item.sourceUrl)) continue;
    const match = matches(company, item, shared);
    if (!match) continue;
    for (const k of fields) {
      const sourceUrl = publicURL(item.evidence?.[k] ?? item.sourceUrl)?.href;
      const raw = cleanValue(k, item);
      const value = Array.isArray(raw)
        ? addedListEntries(
            k,
            k === "people" ? (company.people ?? []) : (company.profiles ?? []),
            raw,
          )
        : raw;
      if (
        !sourceUrl ||
        value === undefined ||
        (Array.isArray(value) && !value.length) ||
        sameValue(k, value, company[k]) ||
        found.some((v) => v.field === k && isDeepStrictEqual(v.value, value))
      )
        continue;
      found.push({
        field: k,
        value,
        source: item.source,
        sourceUrl,
        strong: match === "strong",
        reason:
          match === "weak"
            ? "Confira a identidade da empresa ou filial."
            : "Dados encontrados em fonte vinculada à empresa.",
      });
    }
  }
  return found.map((v) => {
    const saved = company[v.field];
    const occupied = Array.isArray(saved) ? saved.length > 0 : !!saved;
    const manual = company.edited_fields?.includes(v.field);
    const competing = found.some(
      (other) =>
        other.field === v.field && !isDeepStrictEqual(v.value, other.value),
    );
    const reason = manual
      ? "Campo editado pela equipe."
      : occupied
        ? "Já existe um valor na ficha."
        : competing
          ? "As fontes sugerem valores diferentes."
          : v.reason;
    return {
      ...v,
      reason,
      apply: v.strong && !manual && !occupied && !competing,
    };
  });
}
