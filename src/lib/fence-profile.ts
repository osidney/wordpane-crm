import { contactProfileSchema, emptyContactProfile, socialLabels, webLink, type ContactProfile } from "./contact-profile";

type Remote = Record<string, unknown>;
const asText = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "");
const fieldMap = {
  address: ["address_1", "address", "street"],
  addressNumber: ["address_number", "street_number", "numero"],
  complement: ["address_2", "complement"],
  province: ["district", "neighborhood", "neighbourhood", "bairro"],
  city: ["city"],
  state: ["state"],
  country: ["country"],
  postalCode: ["postcode", "postal_code", "zip_code"],
} as const;
type Network = keyof typeof socialLabels;
const networkDomains: Record<Network, string[]> = {
  instagram: ["instagram.com"], linkedin: ["linkedin.com"], facebook: ["facebook.com","fb.com"],
  youtube: ["youtube.com","youtu.be"], tiktok: ["tiktok.com"], x: ["x.com","twitter.com"],
};
function networkOf(url: string) {
  const host = new URL(url).hostname.toLowerCase();
  return (Object.keys(networkDomains) as Network[]).find(key =>
    networkDomains[key].some(domain => host === domain || host.endsWith("." + domain)));
}

export function portalProfile(row: Remote, documentField: string) {
  const result = emptyContactProfile();
  const read = (...keys: string[]) => keys.map(k => asText(row[k])).find(Boolean) || "";
  const doc = read(documentField);
  if (/^[\d./ -]+$/.test(doc)) {
    const digits = doc.replace(/\D/g, "");
    if (/^(?:\d{11}|\d{14})$/.test(digits)) result.cpfCnpj = digits;
  }
  result.kind = result.cpfCnpj ? result.cpfCnpj.length === 14 ? "company" : "person" : read("company") ? "company" : "person";
  for (const key of ["email", "billing_email"]) {
    const email = contactProfileSchema.shape.email.safeParse(read(key));
    if (email.success && email.data) { result.email = email.data; break; }
  }
  for (const [key, aliases] of Object.entries(fieldMap) as [keyof typeof fieldMap, readonly string[]][]) {
    const field = contactProfileSchema.shape[key].safeParse(read(...aliases));
    if (field.success) result[key] = field.data;
  }
  const website = webLink.safeParse(read("website", "company_website", "site"));
  if (website.success) result.website = website.data;
  const socials = row.socials && typeof row.socials === "object" ? row.socials as Remote : {};
  for (const network of Object.keys(networkDomains) as Network[]) {
    const parsed = webLink.safeParse(read(network, network + "_url", ...(network === "x" ? ["twitter"] : [])) || asText(socials[network]));
    if (parsed.success && parsed.data && networkOf(parsed.data) === network) result.socials[network] = parsed.data;
  }
  for (const [key, raw] of Object.entries(row)) {
    if (!/^custom_\d+$/.test(key) || key === documentField) continue;
    const parsed = webLink.safeParse(asText(raw));
    if (!parsed.success || !parsed.data) continue;
    const network = networkOf(parsed.data);
    if (network && !result.socials[network]) result.socials[network] = parsed.data;
  }
  return result;
}

export function fillPortalProfile(current: ContactProfile, incoming: ContactProfile) {
  const profile = { ...current, socials: { ...current.socials } };
  const conflict = !!current.cpfCnpj && !!incoming.cpfCnpj && current.cpfCnpj !== incoming.cpfCnpj;
  if (conflict || (current.kind === "company" && incoming.cpfCnpj.length === 11))
    return {profile, count: 0, conflict: true};
  let count = 0;
  for (const key of ["email", "cpfCnpj", "website", ...Object.keys(fieldMap)] as (keyof typeof fieldMap | "email" | "cpfCnpj" | "website")[]) {
    if (!profile[key] && incoming[key]) { profile[key] = incoming[key]; count++; }
  }
  if (!current.cpfCnpj && incoming.kind === "company" && current.kind !== "company") { profile.kind = "company"; count++; }
  for (const key of Object.keys(socialLabels) as Network[]) {
    if (!profile.socials[key] && incoming.socials[key]) { profile.socials[key] = incoming.socials[key]; count++; }
  }
  return {profile, count, conflict: false};
}
