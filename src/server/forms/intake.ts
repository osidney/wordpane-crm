import { and, eq, gt, isNotNull, isNull, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { encryptSecret } from "@/lib/crypto";
import { contactProfileDetail } from "@/server/contact-profile";
import { createLeadForContact } from "@/server/inbox/lead-activity";
import { profileFormFields, formKey } from "@/lib/form-mapping";
import { FormError, type readSubmission } from "./payload";

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Hook = typeof schema.formHook.$inferSelect;
export type Submission = Awaited<ReturnType<typeof readSubmission>>;
const { contact, lead, leadActivity } = schema;

function phoneVariants(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return [];
  if (digits.length === 10 || digits.length === 11) return [digits, "55" + digits];
  return digits.startsWith("55") && (digits.length === 12 || digits.length === 13)
    ? [digits, digits.slice(2)] : [digits];
}

export async function lockFormIntake(tx: Transaction, org: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${org + ":form-intake"}, 0))`);
}

export async function matchingContacts(tx: Transaction, org: string, { phone, email }: Submission) {
  const numbers = phoneVariants(phone);
  const contacts = new Map<string, { id: string; name: string; phone: string | null; byPhone: boolean; byEmail: boolean; conflict: boolean }>();
  const numberMatch = numbers.length
    ? sql`regexp_replace(coalesce(${contact.phone}, ''), '[^0-9]', '', 'g') in (${sql.join(numbers.map(number => sql`${number}`), sql`, `)})`
    : undefined;
  const emailMatch = email ? or(
    isNotNull(contact.directoryProfile),
    sql`lower(trim(coalesce(${contact.ficha}->>'E-mail', ${contact.ficha}->>'Email', ${contact.ficha}->>'email'))) = ${email}`,
  ) : undefined;

  // Os e-mails do perfil estão criptografados. Leia em lotes, considerando
  // também os cadastros antigos que guardavam o e-mail apenas na ficha.
  let after = "";
  for (;;) {
    const rows = await tx.select({
      id: contact.id, name: contact.name, phone: contact.phone,
      directoryProfile: contact.directoryProfile, ficha: contact.ficha,
      notes: contact.notes, aiPaused: contact.aiPaused,
    }).from(contact).where(scoped(contact.organizationId, org,
      isNull(contact.archivedAt), or(numberMatch, emailMatch), gt(contact.id, after),
    )).orderBy(contact.id).limit(200);
    for (const row of rows) {
      const knownEmail = contactProfileDetail(row).profile.email.trim().toLowerCase();
      const byPhone = numbers.includes(row.phone?.replace(/\D/g, "") ?? "");
      const byEmail = !!email && email === knownEmail;
      if (byPhone || byEmail) contacts.set(row.id, {
        id: row.id, name: row.name, phone: row.phone, byPhone, byEmail,
        conflict: (byEmail && !!row.phone && !!phone && !byPhone) ||
          (byPhone && !!knownEmail && !!email && !byEmail),
      });
    }
    if (rows.length < 200) break;
    after = rows[rows.length - 1]!.id;
  }
  return [...contacts.values()];
}

export async function saveFormSubmission(
  tx: Transaction, hook: Hook, data: Submission, now: Date, contactId?: string,
  keepIdentity?: { phone: boolean; email: boolean },
) {
  const org = hook.organizationId;
  if (!hook.ownerId) throw new FormError(409, "Configure um webhook com responsável ativo.");
  const ficha: Record<string, string> = { "Formulário": hook.name, ...data.extras };
  if (data.origin.utm_campaign) ficha["Campanha"] = data.origin.utm_campaign;
  if (data.email) ficha["E-mail"] = data.email;
  if (data.page) ficha["Página de origem"] = data.page;
  if (data.service) ficha["Serviço de interesse"] = data.service;
  const fields = {
    ...ficha,
    ...Object.fromEntries(Object.entries(data.extras).map(([key, value]) => [key, value.slice(0, 500)])),
  };

  if (contactId) {
    const where = scoped(contact.organizationId, org, eq(contact.id, contactId), isNull(contact.archivedAt));
    const [row] = await tx.select().from(contact).where(where).for("update");
    if (!row) throw new FormError(409, "O contato selecionado não está mais disponível.");
    const { profile } = contactProfileDetail(row);
    if (!profile.email && !keepIdentity?.email) profile.email = data.email;
    for (const key of profileFormFields) {
      if (profile[key] || !data.profile[key]) continue;
      if (key === "cpfCnpj" && profile.kind !== data.profile.kind) {
        if (profile.kind === "company") continue;
        profile.kind = data.profile.kind;
      }
      profile[key] = data.profile[key];
    }
    const merged = { ...row.ficha };
    const existingKeys = new Set(Object.entries(merged).filter(([, value]) => value != null && value !== "").map(([key]) => formKey(key)));
    for (const [key, value] of Object.entries(fields)) {
      if (key === "E-mail" && keepIdentity?.email) continue;
      if (!existingKeys.has(formKey(key))) merged[key] = value;
    }
    await tx.update(contact).set({
      phone: row.phone || (!keepIdentity?.phone ? data.phone : "") || null,
      ficha: merged,
      directoryProfile: encryptSecret(JSON.stringify(profile)),
      updatedAt: now,
    }).where(where);
  } else {
    contactId = newId("contact");
    await tx.insert(contact).values({
      id: contactId, organizationId: org, waIdentity: "form:" + contactId,
      phone: data.phone || null, name: data.name, nameSource: "manual", source: "otro",
      ficha: fields, directoryProfile: encryptSecret(JSON.stringify(data.profile)),
    });
  }

  const leadScope = scoped(lead.organizationId, org, eq(lead.isPrimary, true), eq(lead.contactId, contactId));
  const [existing] = await tx.select().from(lead).where(leadScope).for("update");
  const created = !existing ? await createLeadForContact({
    organizationId: org, contactId, at: now, stageId: hook.entryStage ?? undefined,
  }, tx) : null;
  const offer = existing ?? created;
  if (!offer) throw new FormError(409, "O funil de vendas precisa de uma etapa aberta.");
  const due = new Date(now.getTime() + hook.minutes * 60000);
  const title = data.service
    ? (created ? "Primeiro contato · " : "Novo pedido · ") + data.service.slice(0, 170)
    : created ? "Primeiro contato" : "Acompanhar novo formulário";
  const schedule = hook.published?.schedule !== false && (!existing || (!existing.removedFromFunnelAt && !existing.nextAction));
  await tx.update(lead).set({
    lastActivityAt: now,
    updatedAt: now,
    ...(created ? { adOrigin: data.origin } : {}),
    ...(schedule ? {
      nextAction: title, nextDue: due, nextOwner: hook.ownerId,
      nextVersion: (existing?.nextVersion ?? 0) + 1,
    } : {}),
  }).where(and(leadScope, eq(lead.id, offer.id)));

  await tx.insert(leadActivity).values([
    {
      id: crypto.randomUUID(), leadId: offer.id, kind: "note",
      body: [
        (hook.draft ? "Formulário · " : "Recebido por webhook · ") + hook.name,
        ...Object.entries(ficha).filter(([key]) => key !== "Formulário").map(([key, value]) => key + " · " + value),
        data.message,
      ].filter(Boolean).join("\n"),
    },
    ...(schedule ? [{ id: crypto.randomUUID(), leadId: offer.id, kind: "scheduled" as const, body: title, due }] : []),
  ]);
  return offer.id;
}
