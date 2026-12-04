import { sql } from "drizzle-orm";
import { getDb, getSql, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { normalizeRecipient } from "@/lib/meta/client";
import { uazAddress, uazKey, PRIMARY_UAZ } from "@/lib/uaz-account";
import { publish } from "./events/bus";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Kind = "contact" | "billing";

export async function captureRegistrationRoute(
  tx: Tx,
  org: string,
  contactId: string,
  hash: string,
  kind: Kind,
) {
  const [contact] = await tx.execute<{
    phone: string | null;
    wa_identity: string;
    wa_user_id: string | null;
    conversation_id: string | null;
    channel: string | null;
  }>(sql`
    select c.phone,c.wa_identity,c.wa_user_id,cv.id as conversation_id,cv.channel from contact c
    left join lateral (select id,channel from conversation where organization_id=c.organization_id and contact_id=c.id and not is_test order by (channel='whatsapp') desc,updated_at desc,id limit 1) cv on true
    where c.organization_id=${org} and c.id=${contactId}`);
  if (!contact) throw new Error("Contato indisponível.");
  let provider: string | null = null,
    sender: string | null = null,
    recipient: string | null = null,
    businessPhone: string | null = null;
  if (contact.channel === "whatsapp") {
    const key = uazKey(contact.wa_identity);
    const [uaz] =
      process.env.UAZAPI_ENABLED === "true"
        ? await tx.execute<{ instance_id: string }>(
            sql`select instance_id from uazapi_credentials where organization_id=${org} and account_key=${key} and active`,
          )
        : [];
    if (uaz) {
      provider = "uazapi";
      sender = uaz.instance_id;
      const address = uazAddress(contact.wa_identity);
      recipient =
        contact.phone?.replace(/\D/g, "") ||
        (address.endsWith("@lid") ? address : null);
    } else if (key === PRIMARY_UAZ) {
      const [meta] = await tx.execute<{
        phone_number_id: string;
        display_phone_number: string | null;
      }>(
        sql`select phone_number_id,display_phone_number from meta_credentials where organization_id=${org}`,
      );
      if (meta) {
        provider = "meta";
        sender = meta.phone_number_id;
        recipient = contact.phone
          ? normalizeRecipient(contact.phone)
          : contact.wa_user_id;
        const digits = meta.display_phone_number?.replace(/\D/g, "");
        if (digits && /^[1-9]\d{6,14}$/.test(digits)) businessPhone = digits;
      }
    }
  }
  await tx.execute(sql`insert into registration_completion (token_hash,organization_id,contact_id,kind,conversation_id,provider,sender_ref,recipient,business_phone)
    values (${hash},${org},${contactId},${kind},${contact.conversation_id},${provider},${sender},${recipient},${businessPhone}) on conflict (token_hash) do nothing`);
  return contact.channel === "whatsapp" ? contact.conversation_id : null;
}

export async function completeRegistration(
  tx: Tx,
  org: string,
  contactId: string,
  hash: string,
  kind: Kind,
) {
  // Links issued before this migration have no saved route yet.
  const existing = await tx.execute(
    sql`select token_hash from registration_completion where token_hash=${hash}`,
  );
  if (!existing.length)
    await captureRegistrationRoute(tx, org, contactId, hash, kind);
  const [row] = await tx.execute<{
    conversation_id: string | null;
    status: string;
  }>(sql`update registration_completion
    set completed_at=now(),status=case when conversation_id is not null and sender_ref is not null and recipient is not null then 'pending' else 'unavailable' end
    where token_hash=${hash} and organization_id=${org} and contact_id=${contactId} and status='issued' returning conversation_id,status`);
  if (!row) throw new Error("Este cadastro já foi concluído.");
  const conversationId = row.conversation_id;
  const texto =
    (kind === "billing"
      ? "O cliente concluiu o cadastro de faturamento pelo link."
      : "O cliente preencheu os dados cadastrais pelo link.") +
    (row.status === "unavailable"
      ? " A confirmação pelo WhatsApp está indisponível para esta conversa."
      : "");
  const [note] = conversationId
    ? await tx
        .insert(schema.conversationNote)
        .values({
          id: newId("conversationNote"),
          organizationId: org,
          conversationId,
          texto,
        })
        .returning()
    : [];
  return { org, contactId, conversationId, note };
}

export function publishRegistration(
  result: Awaited<ReturnType<typeof completeRegistration>>,
) {
  const { org, contactId, conversationId, note } = result;
  publish(org, {
    type: "contact.registration.completed",
    data: { contactId, conversationId },
  });
  if (note && conversationId)
    publish(org, {
      type: "note.new",
      data: {
        conversationId,
        note: {
          id: note.id,
          conversationId,
          texto: note.texto,
          createdAt: note.createdAt.toISOString(),
          autor: null,
          puedeBorrar: false,
        },
      },
    });
}

export async function registrationCompletedAt(
  org: string,
  contactId: string,
): Promise<string | null> {
  const [row] =
    await getSql()`select max(completed_at) as completed from registration_completion where organization_id=${org} and contact_id=${contactId}`;
  return row?.completed ? new Date(row.completed).toISOString() : null;
}

export async function registrationWhatsappUrl(
  hash: string,
): Promise<string | null> {
  const [row] =
    await getSql()`select business_phone from registration_completion where token_hash=${hash} and completed_at is not null`;
  return row?.business_phone ? "https://wa.me/" + row.business_phone : null;
}
