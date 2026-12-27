import { whatsappNumbers, lockWhatsappNumber, whatsappNumberMatch, whatsappContactOrder } from "./inbox/whatsapp-number";
import { completeRegistration, publishRegistration } from "./registration-completion";
import { birthdayKey } from "@/lib/birthday";
import { createHash } from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { normalizeMx } from "@/lib/meta/client";
import { uazKey, uazIdentity } from "@/lib/uaz-account";
import {
  contactProfileSchema,
  emptyContactProfile,
  webLink,
  type ProfileInput,
} from "@/lib/contact-profile";
import { normalizeLookupCode } from "@/lib/contact-lookup";
import { billingDetails, type BillingDetails } from "@/lib/billing-profile";
import type { EncryptedValue } from "@/lib/crypto";
import type { ContactProfile } from "@/lib/contact-profile";

const c = schema.contact;
const b = schema.billingProfile;
const billingFields = [
  "email",
  "cpfCnpj",
  "postalCode",
  "address",
  "addressNumber",
  "complement",
  "province",
  "city",
  "state",
] as const;
function sameNumber(a: string, b: string) {
  // O cadastro brasileiro de faturamento também aceita o número sem DDI.
  return (
    a === b ||
    ("55" + a === b && a.length >= 10) ||
    ("55" + b === a && b.length >= 10)
  );
}
export function isContactPayer(
  name: string,
  phone: string | null,
  profile: ContactProfile,
  payer: BillingDetails,
) {
  if (profile.cpfCnpj) return profile.cpfCnpj === payer.cpfCnpj;
  const normalized = (v: string) =>
    v
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim()
      .replace(/\s+/g, " ");
  return (
    normalized(name) === normalized(payer.name) &&
    !!phone &&
    sameNumber(phone.replace(/\D/g, ""), payer.phone)
  );
}
export function contactProfileDetail(
  row: Pick<typeof c.$inferSelect, "id" | "name" | "phone" | "notes" | "aiPaused" | "directoryProfile" | "ficha">,
  encryptedPayer?: EncryptedValue | null,
) {
  const profile = row.directoryProfile
    ? contactProfileSchema.parse(
        JSON.parse(decryptSecret(row.directoryProfile)),
      )
    : legacyProfile(row.ficha ?? {});
  const payer = encryptedPayer
    ? billingDetails.parse(JSON.parse(decryptSecret(encryptedPayer)))
    : null;
  if (payer && isContactPayer(row.name, row.phone, profile, payer)) {
    for (const key of billingFields) profile[key] = payer[key];
    profile.kind = payer.cpfCnpj.length === 14 ? "company" : "person";
  }
  const contact = {
    id: row.id,
    name: row.name,
    phone: row.phone,
    notes: row.notes,
    aiPaused: row.aiPaused,
  };
  const revision = createHash("sha256")
    .update(JSON.stringify([contact, profile]))
    .digest("hex");
  return { contact, profile, revision };
}

// A ficha descoberta pelo agente pode conter texto livre e chaves antigas.
function legacyProfile(ficha: Record<string, unknown>) {
  const profile = emptyContactProfile();
  const value = (...keys: string[]) =>
    keys
      .map((key) => ficha[key])
      .find((x): x is string => typeof x === "string")
      ?.trim() ?? "";
  const email = value("E-mail", "Email", "email");
  const document = normalizeLookupCode("cnpj", value("CNPJ", "CPF", "cpfCnpj"));
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && email.length <= 254)
    profile.email = email;
  if (/^(\d{11}|[A-Z0-9]{12}\d{2})$/.test(document)) {
    profile.cpfCnpj = document;
    profile.kind = document.length === 14 ? "company" : "person";
  }
  const website = webLink.safeParse(value("Site", "site", "website"));
  if (website.success) profile.website = website.data;
  return profile;
}
export async function readContactProfile(org: string, id: string) {
  const [row] = await getDb()
    .select({ contact: c, details: b.details })
    .from(c)
    .leftJoin(
      b,
      and(eq(b.contactId, c.id), eq(b.organizationId, c.organizationId)),
    )
    .where(scoped(c.organizationId, org, eq(c.id, id)));
  return row ? contactProfileDetail(row.contact, row.details) : null;
}
export class ContactProfileError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function lockMatchingNumber(
  tx: Pick<ReturnType<typeof getDb>, "select" | "execute">,
  org: string,
  account: string,
  phone: string,
  id?: string,
) {
  await lockWhatsappNumber(tx, org, account, phone);
  const [conflict] = await tx
    .select({ id: c.id, name: c.name })
    .from(c)
    .where(
      scoped(
        c.organizationId,
        org,
        eq(c.channel, "whatsapp"),
        id ? ne(c.id, id) : undefined,
        whatsappNumberMatch(account, phone),
      ),
    )
    .orderBy(...whatsappContactOrder())
    .limit(1);
  return conflict;
}
export async function writeContactProfile(
  org: string,
  id: string,
  input: ProfileInput,
  registrationHash?: string,
  marketingPhone?: string | null,
) {
  const duplicate = () =>
    new ContactProfileError(
      409,
      "Já existe um contato com esse telefone nesta conta de WhatsApp.",
    );
  try {
    const result = await getDb().transaction(async (tx) => {
      const where = scoped(c.organizationId, org, eq(c.id, id));
      const [before] = await tx.select().from(c).where(where).for("update");
      if (!before)
        throw new ContactProfileError(404, "Contato não encontrado.");
      const billingScope = scoped(b.organizationId, org, eq(b.contactId, id));
      const [stored] = await tx
        .select({ details: b.details })
        .from(b)
        .where(billingScope)
        .for("update");
      const current = contactProfileDetail(before, stored?.details);
      if (current.revision !== input.revision)
        throw new ContactProfileError(
          409,
          "A ficha mudou enquanto você editava. Reabra o contato para ver as alterações.",
        );
      if (registrationHash) {
        if (before.archivedAt) throw new ContactProfileError(410,"Este cadastro não está disponível.");
        const used = await tx.execute(sql`delete from contact_registration_link where organization_id=${org} and contact_id=${id} and token_hash=${registrationHash} and expires_at>now() returning contact_id`);
        if (marketingPhone && marketingPhone === before.phone && before.channel === "whatsapp") {
          const numbers = whatsappNumbers(marketingPhone);
          await tx.execute(sql`insert into wa_marketing_permission(organization_id,phone,allowed,source)
            select ${org},${numbers[0]},true,${"Aceite no cadastro · "+id}
            where not exists(select 1 from wa_marketing_permission where organization_id=${org}
              and phone in (${numbers[0]},${numbers[1] ?? numbers[0]})) on conflict do nothing`);
        }
        if (!used.length) throw new ContactProfileError(410,"Este link venceu ou já foi utilizado.");
      }
      const completion = registrationHash ? await completeRegistration(tx,org,id,registrationHash,"contact") : null;
      const phone = input.phone ? normalizeMx(input.phone) : null;
      let identity = before.waIdentity;
      const changedNumber =
        phone !== before.phone && before.channel === "whatsapp" && !before.waIdentity.startsWith("wame:");
      const isNumericIdentity = /^(?:uazacct:[\w-]+:)?\d+$/.test(identity);
      if (changedNumber) {
        if (!phone && isNumericIdentity)
          throw new ContactProfileError(
            422,
            "Informe o número que substituirá o WhatsApp deste contato.",
          );
        if (phone) {
          const account = uazKey(identity);
          const next = uazIdentity(account, phone);
          const conflict = await lockMatchingNumber(
            tx,
            org,
            account,
            phone,
            id,
          );
          if (conflict) throw duplicate();
          if (isNumericIdentity) identity = next;
        }
      }
      const [after] = await tx
        .update(c)
        .set({
          name: input.name,
          ...(input.name !== before.name
            ? { nameSource: "manual" as const }
            : {}),
          phone,
          waIdentity: identity,
          ...(changedNumber && isNumericIdentity ? { waUserId: null } : {}),
          notes: input.notes || null,
          aiPaused: input.aiPaused,
          updatedAt: new Date(),
          birthdayKey: birthdayKey(input.profile),
          directoryProfile: encryptSecret(JSON.stringify(input.profile.kind === "person" ? input.profile : { ...input.profile, birthDate: null })),
        })
        .where(where)
        .returning();
      // A ficha só substitui o pagador anterior se ambos eram a mesma pessoa
      // e um dado de faturamento foi efetivamente editado.
      if (
        stored?.details &&
        (phone !== before.phone ||
          input.name !== before.name ||
          billingFields.some(
            (key) => input.profile[key] !== current.profile[key],
          ))
      ) {
        const payer = billingDetails.parse(
          JSON.parse(decryptSecret(stored.details)),
        );
        if (isContactPayer(before.name, before.phone, current.profile, payer))
          await tx.update(b).set({ details: null }).where(billingScope);
      }
      const chat = schema.conversation;
      if (
        input.aiPaused !== before.aiPaused ||
        (changedNumber && isNumericIdentity)
      )
        await tx
          .update(chat)
          .set({
            ...(input.aiPaused !== before.aiPaused
              ? { aiEnabled: !input.aiPaused }
              : {}),
            ...(changedNumber && isNumericIdentity
              ? { lastInboundAt: null }
              : {}),
            updatedAt: new Date(),
          })
          .where(
            scoped(
              chat.organizationId,
              org,
              eq(chat.contactId, id),
              eq(chat.isTest, false),
            ),
          );
      return {detail:contactProfileDetail(after!),completion};
    });
    if (result.completion) publishRegistration(result.completion);
    return result.detail;
  } catch (error) {
    const e = error as { code?: string; cause?: { code?: string } };
    if (e.code === "23505" || e.cause?.code === "23505") throw duplicate();
    throw error;
  }
}
