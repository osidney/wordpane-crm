import { consentStatus } from "./campaigns/consent";
import { randomBytes, createHash } from "node:crypto";
import { z } from "zod";
import { getDb, getSql } from "@/lib/db";
import { sql } from "drizzle-orm";
import { captureRegistrationRoute, registrationWhatsappUrl } from "./registration-completion";
import { getEnv } from "@/lib/env";
import {
  contactPhone,
  contactProfileSchema,
  socialLabels,
} from "@/lib/contact-profile";
import {
  readContactProfile,
  writeContactProfile,
  ContactProfileError,
} from "./contact-profile";
import {
  registrationLabels,
  type RegistrationField,
} from "@/lib/contact-registration";
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const invalid = () =>
  new ContactProfileError(
    410,
    "Este link venceu, foi substituído ou já foi utilizado. Solicite um novo link à equipe.",
  );
export async function issueRegistration(org: string, id: string) {
  const token = randomBytes(32).toString("base64url");
  const hash = digest(token);
  const conversationId = await getDb().transaction(async (tx) => {
    const rows = await tx.execute(sql`insert into contact_registration_link (organization_id,contact_id,token_hash,expires_at)
      select organization_id,id,${hash},now()+interval '7 days' from contact where organization_id=${org} and id=${id} and archived_at is null
      on conflict (organization_id,contact_id) do update set token_hash=excluded.token_hash,expires_at=excluded.expires_at returning expires_at`);
    if (!rows.length) throw new ContactProfileError(404, "Contato indisponível.");
    await tx.execute(sql`delete from registration_completion where organization_id=${org} and contact_id=${id} and kind='contact' and status='issued'`);
    return captureRegistrationRoute(tx,org,id,hash,"contact");
  });
  const url = new URL("/completar-cadastro", getEnv().APP_BASE_URL);
  url.hash = token;
  return { url: url.href, conversationId };
}
export const registrationBody = z
  .object({
    token: z.string().regex(/^[\w-]{43}$/),
    submission: z
      .object({
        name: z.string().trim().max(120).default(""),
        phone: contactPhone.default(""),
        profile: contactProfileSchema,
        marketing: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
async function registrationContact(hash: string) {
  const [link] =
    await getSql()`select l.organization_id,l.contact_id, (c.channel='whatsapp' and coalesce(c.wa_identity,'') not like '%@g.us'
    and exists(select 1 from settings_module sm where sm.organization_id=l.organization_id and sm.module='campaigns')) marketing from contact_registration_link l join contact c on c.organization_id=l.organization_id and c.id=l.contact_id and c.archived_at is null where l.token_hash=${hash} and l.expires_at>now()`;
  if (!link) throw invalid();
  const current = await readContactProfile(
    link.organization_id,
    link.contact_id,
  );
  if (!current) throw invalid();
  const { contact, profile } = current;
  return { link, current, contact, profile };
}
export async function registrationLookupAccess(token: string) {
  const key = digest(token);
  const { profile } = await registrationContact(key);
  return { key, cnpj: !profile.cpfCnpj, cep: !profile.postalCode, existingPostalCode: profile.postalCode };
}
export async function processRegistration(input: z.infer<typeof registrationBody>) {
  const hash = digest(input.token);
  const { link, current, contact, profile } = await registrationContact(hash);
  const missing = (
    Object.keys(registrationLabels) as RegistrationField[]
  ).filter((k) => !(k === "name" || k === "phone" ? contact[k] : profile[k]));
  const socials = (
    Object.keys(socialLabels) as (keyof typeof socialLabels)[]
  ).filter((k) => !profile.socials[k]);
  const marketing = !!link.marketing && !!contact.phone && /^[1-9][0-9]{7,14}$/.test(contact.phone)
    && await consentStatus(link.organization_id,contact.phone) === null;
  if (!input.submission)
    return {
      marketing,
      missing,
      socials,
      kind: profile.kind,
      canChooseKind: !profile.cpfCnpj && !profile.people.length,
      canAddPeople: !profile.people.length,
    };
  const submitted = input.submission,
    next = { ...profile, socials: { ...profile.socials } };
  for (const k of missing)
    if (k !== "name" && k !== "phone" && (k !== "companyName" || submitted.profile.kind === "company") && submitted.profile[k])
      next[k] = submitted.profile[k];
  for (const k of socials)
    if (submitted.profile.socials[k])
      next.socials[k] = submitted.profile.socials[k];
  if (!profile.cpfCnpj && !profile.people.length)
    next.kind = submitted.profile.kind;
  if (next.kind === "company" && !profile.people.length)
    next.people = submitted.profile.people;
  const parsed = contactProfileSchema.safeParse(next);
  if (!parsed.success)
    throw new ContactProfileError(
      422,
      "Confira o tipo de cadastro e os dados informados.",
    );
  const name = contact.name || submitted.name,
    phone = contact.phone || submitted.phone;
  if (!name)
    throw new ContactProfileError(422, "Informe seu nome ou razão social.");
  if (
    !(marketing && submitted.marketing) &&
    name === contact.name &&
    phone === (contact.phone || "") &&
    JSON.stringify(next) === JSON.stringify(profile)
  )
    throw new ContactProfileError(422, "Preencha pelo menos um dado pendente.");
  await writeContactProfile(
    link.organization_id,
    link.contact_id,
    {
      name,
      phone,
      notes: contact.notes || "",
      aiPaused: contact.aiPaused,
      revision: current.revision,
      profile: parsed.data,
    },
    hash,
    marketing && submitted.marketing ? contact.phone : undefined,
  );
  return { saved: true, whatsappUrl: await registrationWhatsappUrl(hash) };
}
