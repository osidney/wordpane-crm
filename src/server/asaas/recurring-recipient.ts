import { z } from "zod";
import type { TransactionSql } from "postgres";
import { getSql } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { PRIMARY_UAZ, uazIdentity } from "@/lib/uaz-account";
import { senders, senderRef } from "@/server/campaigns/service";
import { listUazAccounts } from "@/server/uazapi/settings";
import { BillingError, requestAsaas, type Access } from "./client";

type Db = ReturnType<typeof getSql> | TransactionSql;
type Recipient = { id: string; name: string; phone: string };
type Payer = { id: string; name: string; phone: string | null };

export function payerPhone(raw?: string | null) {
  if (!raw || !/^[\d\s().+-]+$/.test(raw)) return null;
  const digits = raw.replace(/\D/g, "");
  if (!/^[1-9][0-9]{7,14}$/.test(digits)) return null;
  if (!raw.trim().startsWith("+") && [10, 11].includes(digits.length))
    return "55" + digits;
  return digits.length >= 10 ? digits : null;
}

export async function readPayer(
  org: string,
  access: Access,
  id: string,
): Promise<Payer> {
  const payer = await requestAsaas(
    access,
    "/customers/" + encodeURIComponent(id),
    z.object({
      id: z.string(),
      name: z.string().nullish(),
      mobilePhone: z.string().nullish(),
      phone: z.string().nullish(),
      deleted: z.boolean().optional(),
    }),
  );
  if (payer.id !== id || payer.deleted)
    throw new BillingError("O pagador da fatura está indisponível.");
  await getSql()`insert into asaas_payer_link(organization_id,environment,customer_id,payer_name,fetched_at)
    values(${org},${access.environment},${id},${payer.name || null},now()) on conflict (organization_id,environment,customer_id)
    do update set payer_name=excluded.payer_name,fetched_at=now()`;
  return {
    id,
    name: payer.name || "Pagador Asaas",
    phone: payerPhone(payer.mobilePhone) || payerPhone(payer.phone),
  };
}

function realContact(sql: Db) {
  return sql`p.archived_at is null and (not exists(select 1 from conversation lab where lab.organization_id=p.organization_id and lab.contact_id=p.id and lab.is_test)
   or exists(select 1 from conversation cv where cv.organization_id=p.organization_id and cv.contact_id=p.id and not cv.is_test))`;
}
export async function findPayerContacts(org: string, query: string) {
  const sql = getSql(),
    digits = query.replace(/\D/g, "");
  const rows = await sql<
    Recipient[]
  >`select p.id,p.name,p.phone from contact p where p.organization_id=${org} and ${realContact(sql)}
  and p.phone is not null and (strpos(lower(p.name),lower(${query}))>0 or
    (${digits.length >= 3} and strpos(regexp_replace(p.phone,'[^0-9]','','g'),${digits})>0)) order by p.name,p.id limit 30`;
  return rows.flatMap((r) => {
    const phone = payerPhone(r.phone);
    return phone ? [{ ...r, phone }] : [];
  });
}

async function contactById(sql: Db, org: string, id: string) {
  const [row] = await sql<
    Recipient[]
  >`select p.id,p.name,p.phone from contact p where p.organization_id=${org} and p.id=${id} and ${realContact(sql)} for share`;
  const phone = payerPhone(row?.phone);
  if (!row || !phone)
    throw new BillingError(
      "Escolha um contato ativo com telefone válido.",
      422,
    );
  return { ...row, phone };
}

async function payerDestination(
  sql: Db,
  org: string,
  access: Access,
  payer: Payer,
  contactId?: string,
  source?: "asaas",
) {
  const [mapping] =
    await sql`select linked,contact_id from asaas_payer_link where organization_id=${org} and environment=${access.environment} and customer_id=${payer.id} for update`;
  const [linked] = mapping?.contact_id
    ? await sql<
        Recipient[]
      >`select p.id,p.name,p.phone from contact p where p.id=${mapping.contact_id} and p.organization_id=${org} and ${realContact(sql)}`
    : [];
  const linkedContact =
    linked && payerPhone(linked.phone)
      ? { ...linked, phone: payerPhone(linked.phone)! }
      : null;
  const chosen =
    source === "asaas"
      ? payer
      : contactId
        ? await contactById(sql, org, contactId)
        : mapping?.linked
          ? linkedContact
          : payer;
  return { linkedContact, chosen };
}

export async function recurringSenders(org: string) {
  const [channels, accounts] = await Promise.all([
    senders(org),
    listUazAccounts(org),
  ]);
  return accounts.some((r) => r.key === PRIMARY_UAZ)
    ? channels.filter((r) => r.id !== "meta")
    : channels;
}

async function matches(sql: Db, org: string, phone: string, key?: string) {
  const domestic =
    phone.startsWith("55") && [12, 13].includes(phone.length)
      ? phone.slice(2)
      : phone;
  return sql<
    {
      contact_id: string;
      name: string;
      phone: string;
      id: string | null;
      key: string;
      open: boolean;
    }[]
  >`
  select p.id contact_id,p.name,p.phone,c.id,coalesce(substring(p.wa_identity from '^uazacct:([^:]+):'),'principal') key,
    coalesce(c.last_inbound_at between now()-interval '24 hours' and now(),false) as open
  from contact p left join conversation c on c.organization_id=p.organization_id and c.contact_id=p.id and c.channel='whatsapp' and not c.is_test
  where p.organization_id=${org} and p.channel='whatsapp' and p.wa_identity not like 'wame:%' and ${realContact(sql)}
    and regexp_replace(p.phone,'[^0-9]','','g') in (${phone},${domestic})
    and (${key ?? null}::text is null or coalesce(substring(p.wa_identity from '^uazacct:([^:]+):'),'principal')=${key ?? null})
    order by p.created_at,p.id`;
}

export async function recipientPreview(
  org: string,
  access: Access,
  payer: Payer,
  contactId?: string,
  source?: "asaas",
) {
  const sql = getSql(),
    { chosen, linkedContact } = await payerDestination(
      sql,
      org,
      access,
      payer,
      contactId,
      source,
    );
  const rows = chosen?.phone ? await matches(sql, org, chosen.phone) : [];
  const senders = (await recurringSenders(org)).filter(
    (s) => s.id !== "meta" || rows.some((r) => r.key === PRIMARY_UAZ && r.open),
  );
  return {
    payer,
    linkedContact,
    senders,
    contacts: rows.flatMap((r) => {
      const channel = senders.find(
        (s) =>
          s.id === "uaz:" + r.key ||
          (s.id === "meta" && r.key === PRIMARY_UAZ && r.open),
      );
      return channel && r.id
        ? [
            {
              id: r.id,
              name: r.name,
              phone: chosen!.phone!,
              channel: channel.name,
              sender: channel.id,
            },
          ]
        : [];
    }),
  };
}

export async function recurringSenderRef(org: string, sender: string) {
  if (!(await recurringSenders(org)).some((s) => s.id === sender))
    throw new BillingError("Selecione uma conexão de WhatsApp ativa.");
  return senderRef(org, sender).catch(() => {
    throw new BillingError("A conexão selecionada está indisponível.");
  });
}

export async function resolveRecipient(
  tx: TransactionSql,
  org: string,
  access: Access,
  payer: Payer,
  choice: {
    sender: string;
    ref: string;
    phone?: string;
    contactId?: string;
    source?: "asaas";
    conversation?: string;
  },
) {
  const { chosen } = await payerDestination(
    tx,
    org,
    access,
    payer,
    choice.contactId,
    choice.source,
  );
  if (!chosen?.phone)
    throw new BillingError(
      "Confira o telefone do Asaas ou vincule um contato com WhatsApp.",
    );
  const phone = chosen.phone;
  if (choice.phone && choice.phone !== phone)
    throw new BillingError(
      "O telefone do pagador mudou. Confira o destinatário.",
    );
  const destination = await resolveWhatsappDestination(tx, org, { ...chosen, phone }, choice);
  if (choice.contactId && !choice.source)
    await tx`update asaas_payer_link set linked=true,contact_id=${choice.contactId}
       where organization_id=${org} and environment=${access.environment} and customer_id=${payer.id}`;
  return destination;
}

export async function resolveWhatsappDestination(tx: TransactionSql, org: string,
  chosen: Recipient, choice: { sender: string; ref: string; conversation?: string }) {
  const phone = chosen.phone;
  const key = choice.sender === "meta" ? PRIMARY_UAZ : choice.sender.slice(4);
  await tx`select pg_advisory_xact_lock(hashtextextended(${[org, key, phone].join(":")},0))`;
  const candidates = await matches(tx, org, phone, key);
  let contact = candidates.find(
    (c) =>
      c.contact_id === chosen.id ||
      (choice.conversation && c.id === choice.conversation),
  );
  if (!contact && candidates.length > 1)
    throw new BillingError(
      "Há mais de um contato com este telefone na conexão. Escolha o cadastro correspondente.",
    );
  contact ??= candidates[0];
  if (choice.conversation && contact?.id !== choice.conversation)
    throw new BillingError("A conversa do pagador mudou.");
  if (choice.sender === "meta" && !contact?.open)
    throw new BillingError(
      "A conexão oficial exige uma conversa com mensagem recebida nas últimas 24 horas.",
    );
  let contactId = contact?.contact_id;
  if (!contactId) {
    const identity = uazIdentity(key, phone);
    const [inserted] =
      await tx`insert into contact(id,organization_id,name,phone,wa_identity,channel)
       values(${newId("contact")},${org},${chosen.name},${phone},${identity},'whatsapp') on conflict do nothing returning id`;
    contactId =
      inserted?.id ||
      (await matches(tx, org, phone, key)).find((r) => r.phone === phone)
        ?.contact_id;
    if (!contactId)
      throw new BillingError(
        "O telefone já está associado a um cadastro. Confira o contato no CRM.",
      );
  }
  const [recipient] =
    await tx`select p.name,p.phone,p.ai_paused from contact p where p.organization_id=${org} and p.id=${contactId} and ${realContact(tx)} for update`;
  if (
    !recipient ||
    (recipient.phone !== phone && payerPhone(recipient.phone) !== phone)
  )
    throw new BillingError("O telefone do contato mudou. Revise o envio.");
  if (recipient.phone !== phone)
    await tx`update contact set phone=${phone},updated_at=now() where id=${contactId} and organization_id=${org}`;
  let conversation = contact?.id;
  if (!conversation) {
    await tx`insert into conversation(id,organization_id,contact_id,channel,ai_enabled)
      values(${newId("conversation")},${org},${contactId},'whatsapp',${!recipient.ai_paused}) on conflict do nothing`;
    const [c] =
      await tx`select id from conversation where organization_id=${org} and contact_id=${contactId} and channel='whatsapp' and not is_test`;
    conversation = c?.id;
  }
  if (!conversation)
    throw new BillingError("Não foi possível localizar a conversa do pagador.");
  return {
    id: conversation,
    name: String(recipient.name),
    phone,
    contactId,
    expectedPhone: phone,
    expectedUazInstance: choice.sender === "meta" ? undefined : choice.ref,
    expectedMetaPhoneNumberId:
      choice.sender === "meta" ? choice.ref : undefined,
  };
}

export async function resolveRecurringReminderRecipient(
  org: string,
  access: Access,
  customerId: string,
  sender: string,
) {
  const [payer, ref] = await Promise.all([
    readPayer(org, access, customerId),
    recurringSenderRef(org, sender),
  ]);
  return getSql().begin((tx) =>
    resolveRecipient(tx, org, access, payer, { sender, ref }),
  );
}
