import { z } from "zod";
import { consentEvidence } from "@/lib/campaign-consent";

export const states = {
  AC: "Acre",
  AL: "Alagoas",
  AP: "Amapá",
  AM: "Amazonas",
  BA: "Bahia",
  CE: "Ceará",
  DF: "Distrito Federal",
  ES: "Espírito Santo",
  GO: "Goiás",
  MA: "Maranhão",
  MT: "Mato Grosso",
  MS: "Mato Grosso do Sul",
  MG: "Minas Gerais",
  PA: "Pará",
  PB: "Paraíba",
  PR: "Paraná",
  PE: "Pernambuco",
  PI: "Piauí",
  RJ: "Rio de Janeiro",
  RN: "Rio Grande do Norte",
  RS: "Rio Grande do Sul",
  RO: "Rondônia",
  RR: "Roraima",
  SC: "Santa Catarina",
  SP: "São Paulo",
  SE: "Sergipe",
  TO: "Tocantins",
};
const inverse = z.boolean();
export const audienceFilter = z.object({
  match: z.enum(["all", "any"]),
  rules: z
    .array(
      z.discriminatedUnion("field", [
        z.object({ field: z.literal("tag"), inverse, value: z.uuid().toLowerCase() }),
        z.object({ field: z.literal("orders"), inverse, value: z.int().min(1).max(10000) }),
        z.object({ field: z.literal("days"), inverse, value: z.int().min(1).max(3650) }),
        z.object({ field: z.literal("region"), inverse, value: z.enum(Object.keys(states)) }),
      ]),
    )
    .max(5),
});
export const normalizedEmail = z.string().trim().toLowerCase().max(254).email();
const contactId = z.string().min(1).max(256);
export const audienceCommand = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("preview"),
    filter: audienceFilter,
    tab: z.enum(["all", "yes", "no"]),
    page: z.int().min(1).max(1000000),
    search: z.string().trim().max(120).default(""),
  }),
  z.object({
    op: z.literal("save"),
    filter: audienceFilter,
    id: z.uuid().optional(),
    name: z.string().trim().min(1).max(48),
  }),
  z.object({ op: z.literal("contact"), contactId }),
  z.object({ op: z.literal("grant"), contactId, email: normalizedEmail, evidence: consentEvidence }),
  z.object({ op: z.literal("withdraw"), contactId, email: normalizedEmail }),
]);

export type AudienceFilter = z.infer<typeof audienceFilter>;
export type AudienceRule = AudienceFilter["rules"][number];
export type AudienceList = { id: string; name: string; filter: AudienceFilter };
export type AudienceLabel = { id: string; name: string };
export type AudienceIndex = { lists: AudienceList[]; labels: AudienceLabel[] };
export const reasons = {
  yes: "Apto",
  out: "Descadastrado",
  invalid: "E-mail inválido",
  duplicate: "Duplicado",
  missing: "Sem autorização",
  blocked: "Bloqueado por etiqueta",
  bounce: "Devolução",
  complaint: "Reclamação",
} as const;
export type Status = keyof typeof reasons;
export type AudienceContact = {
  contactId: string;
  name: string;
  email: string;
  region: string;
  city: string;
  orders: number;
  days: number | null;
  tags: AudienceLabel[];
  status: Status;
};
export type Preview = {
  counts: Record<Status, number>;
  page: number;
  pages: number;
  rows: AudienceContact[];
};
export type ContactDetail = {
  contact: AudienceContact;
  canEdit: boolean;
  consented: boolean;
  events: { at: string; label: string }[];
};

const fold = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const stateByName = new Map(Object.entries(states).map(([uf, name]) => [fold(name), uf]));
export const uf = (s: string) => stateByName.get(fold(s)) ?? s.trim().toUpperCase();
export function matchesAudience(
  c: Pick<AudienceContact, "days" | "tags" | "orders" | "region">,
  filter: AudienceFilter,
) {
  if (!filter.rules.length) return true;
  return filter.rules[filter.match === "all" ? "every" : "some"]((rule) => {
    switch (rule.field) {
      case "tag":
        return c.tags.some((t) => t.id === rule.value) !== rule.inverse;
      case "orders":
        return c.orders >= rule.value !== rule.inverse;
      case "days":
        return c.days !== null && c.days <= rule.value !== rule.inverse;
      case "region":
        return c.region in states && (c.region === rule.value) !== rule.inverse;
    }
  });
}

export function recipientStatus(input: {
  valid: boolean;
  blocked: boolean;
  consented: boolean;
  reason?: "unsubscribe" | "bounce" | "complaint";
}): Status {
  if (!input.valid) return "invalid";
  if (input.reason) return input.reason === "unsubscribe" ? "out" : input.reason;
  if (input.blocked) return "blocked";
  return input.consented ? "yes" : "missing";
}

// Resolve duplicates among *eligible* contacts in the segment, before filtering the preview.
export function segmentAudience(contacts: AudienceContact[], filter: AudienceFilter) {
  const seen = new Set<string>(),
    rows: AudienceContact[] = [];
  for (const c of contacts) {
    if (!matchesAudience(c, filter)) continue;
    if (c.status === "yes") {
      if (seen.has(c.email)) {
        rows.push({ ...c, status: "duplicate" });
        continue;
      }
      seen.add(c.email);
    }
    rows.push(c);
  }
  return rows;
}
export function previewAudience(
  rows: AudienceContact[],
  q: Extract<z.infer<typeof audienceCommand>, { op: "preview" }>,
): Preview {
  const counts = Object.fromEntries(Object.keys(reasons).map((k) => [k, 0])) as Record<Status, number>;
  const search = fold(q.search);
  const sample = rows.filter((c) => {
    counts[c.status]++;
    return (
      (q.tab === "all" || (q.tab === "yes") === (c.status === "yes")) &&
      (!search || fold(c.name + " " + c.email).includes(search))
    );
  });
  const pages = Math.max(1, Math.ceil(sample.length / 12)),
    page = Math.min(q.page, pages);
  return { counts, page, pages, rows: sample.slice((page - 1) * 12, page * 12) };
}
