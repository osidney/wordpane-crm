import { createHash } from "node:crypto";
import type { z } from "zod";
import { getSql } from "@/lib/db";
import { decryptSecret, encryptSecret, type EncryptedValue } from "@/lib/crypto";
import { contactProfileDetail } from "@/server/contact-profile";
import {
  audienceFilter,
  normalizedEmail,
  previewAudience,
  recipientStatus,
  segmentAudience,
  uf,
  type AudienceContact,
  type AudienceFilter,
  type AudienceIndex,
  type AudienceLabel,
  type ContactDetail,
  type audienceCommand,
} from "@/lib/email-marketing/audience";

type Command = z.infer<typeof audienceCommand>;
type Reason = "unsubscribe" | "bounce" | "complaint";
type Recipient = Pick<AudienceContact, "contactId" | "email" | "name">;
type DbContact = Parameters<typeof contactProfileDetail>[0] & {
  payer: EncryptedValue | null;
  blocked: boolean;
  orders: number;
  days: number | null;
  tags: AudienceLabel[];
  grants: string[];
};
export class AudienceError extends Error {}

export const addressHash = (email: string) =>
  createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const directoryFilter = { match: "all", rules: [] } satisfies AudienceFilter;
const reasonLabel = { unsubscribe: "Descadastro", bounce: "Devolução", complaint: "Reclamação" };

export async function audienceIndex(org: string): Promise<AudienceIndex> {
  const sql = getSql();
  const [lists, labels] = await Promise.all([
    sql<
      AudienceIndex["lists"]
    >`select id,name,filter from email_marketing_lists where organization_id=${org} order by name,id`,
    sql<
      AudienceLabel[]
    >`select id::text,name from crm_label where organization_id=${org} and not archived order by name,id`,
  ]);
  return { lists, labels };
}

async function validateLabels(org: string, filter: AudienceFilter) {
  const keys = Array.from(new Set(filter.rules.flatMap((r) => (r.field === "tag" ? [r.value] : []))));
  if (!keys.length) return;
  const rows =
    await getSql()`select id from crm_label where organization_id=${org} and id=any(${keys}::uuid[]) and not archived`;
  if (keys.length !== rows.length)
    throw new AudienceError("Uma etiqueta não está mais disponível. Revise as condições e salve a lista.");
}

export async function saveList(org: string, userId: string, q: Extract<Command, { op: "save" }>) {
  const sql = getSql();
  await validateLabels(org, q.filter);
  try {
    const [saved] = q.id
      ? await sql`update email_marketing_lists set name=${q.name},filter=${JSON.stringify(q.filter)}::text::jsonb,updated_at=now()
        where organization_id=${org} and id=${q.id} returning id`
      : await sql`insert into email_marketing_lists(organization_id,name,filter,created_by)
        values(${org},${q.name},${JSON.stringify(q.filter)}::text::jsonb,${userId}) returning id`;
    if (!saved) throw new AudienceError("Lista indisponível.");
    return { id: String(saved.id) };
  } catch (e) {
    if ((e as { code?: string }).code === "23505")
      throw new AudienceError("Já existe uma lista com esse nome.");
    throw e;
  }
}

// Read the same encrypted profile and verified billing fallback as Contatos.
// Raw profiles and the evidence of third parties never enter a client response.
async function directory(org: string, filter: AudienceFilter, ids?: string[], delivery = false) {
  if (ids?.length === 0) return [];
  await validateLabels(org, filter);
  const sql = getSql();
  const sales = !delivery || filter.rules.some((r) => r.field === "orders" || r.field === "days");
  const labels = !delivery || filter.rules.some((r) => r.field === "tag");
  const result: AudienceContact[] = [];
  const stream = sql<DbContact[]>`
    select c.id,c.name,c.phone,c.notes,c.ai_paused as "aiPaused",c.directory_profile as "directoryProfile",c.ficha,
      b.details as payer, not crm_label_audience(c.organization_id,c.id,null,null) as blocked,
      array(select a.address_hash from email_marketing_consents a
        where a.organization_id=c.organization_id and a.contact_id=c.id) as grants,
      ${
        labels
          ? sql`coalesce((select jsonb_agg(jsonb_build_object('id',t.id,'name',t.name) order by t.name)
        from crm_contact_label x join crm_label t on t.organization_id=x.organization_id and t.id=x.label_id
        where x.organization_id=c.organization_id and x.contact_id=c.id and not t.archived
          and (x.expires_at is null or x.expires_at>now())), '[]'::jsonb)`
          : sql`'[]'::jsonb`
      } as tags,
      ${sales ? sql`p.orders,p.days` : sql`0 as orders,null as days`}
    from contact c
    left join billing_profile b on b.organization_id=c.organization_id and b.contact_id=c.id
    ${
      sales
        ? sql`left join lateral (
      select count(*)::int as orders, (current_date-max(won.at)::date) as days from lead l
      join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id and s.kind='won'
      left join lateral (
        select max(h.occurred_at) as at from lead_stage_event h
        where h.organization_id=l.organization_id and h.lead_id=l.id and h.contact_id=l.contact_id
          and h.to_stage_kind='won' and not h.approximate
      ) won on true
      where l.organization_id=c.organization_id and l.contact_id=c.id and l.removed_from_funnel_at is null
    ) p on true`
        : sql``
    }
    where c.organization_id=${org} and c.archived_at is null and c.wa_identity not like '%@g.us'
      and not exists (select 1 from conversation v where v.organization_id=c.organization_id and v.contact_id=c.id and v.is_test)
      ${ids ? sql`and c.id=any(${ids}::text[])` : sql``}
      ${delivery ? sql`and exists(select 1 from email_marketing_consents a where a.organization_id=c.organization_id and a.contact_id=c.id)` : sql``}
    order by c.name,c.id`;
  // A dedicated cursor does not leave whole encrypted dossiers in memory.
  const identities = new Map<string, string>();
  for await (const batch of stream.cursor(500)) {
    for (const c of batch) {
      let email = "",
        city = "",
        region = "";
      try {
        const { profile } = contactProfileDetail(c, c.payer);
        email = profile.email.trim().toLowerCase();
        city = profile.city;
        region = uf(profile.state);
      } catch {
        // A record that cannot be decoded cannot participate, even with a previous grant.
        email = "";
      }
      const valid = normalizedEmail.safeParse(email).success;
      const hash = valid ? addressHash(email) : "";
      if (valid) identities.set(email, hash);
      const status = recipientStatus({ valid, blocked: c.blocked, consented: c.grants.includes(hash) });
      result.push({
        contactId: c.id,
        name: c.name,
        email,
        city,
        region,
        tags: c.tags,
        orders: c.orders,
        days: c.days,
        status,
      });
    }
  }
  if (identities.size) {
    const hashes = Array.from(identities.values());
    const blocked = await sql<{ hash: string; reason: Reason }[]>`
      select address_hash as hash,reason from email_marketing_suppressions
      where organization_id=${org} and address_hash=any(${hashes}::text[])
      order by case reason when 'complaint' then 3 when 'bounce' then 2 else 1 end`;
    const suppressed = new Map(blocked.map((x) => [x.hash, x.reason]));
    for (const c of result) {
      const reason = suppressed.get(identities.get(c.email) ?? "");
      if (reason) c.status = reason === "unsubscribe" ? "out" : reason;
    }
  }
  return result;
}

export async function audiencePreview(org: string, q: Extract<Command, { op: "preview" }>) {
  return previewAudience(segmentAudience(await directory(org, q.filter), q.filter), q);
}

function toRecipient({ contactId, email, name }: AudienceContact): Recipient {
  return { contactId, email, name };
}

export async function recipients(org: string, listId: string): Promise<Recipient[]> {
  return (await recipientSnapshot(org, listId, false)).rows;
}

export async function recipientSnapshot(org: string, listId: string, exclusions: boolean) {
  const [list] =
    await getSql()`select filter from email_marketing_lists where organization_id=${org} and id=${listId}`;
  if (!list) throw new AudienceError("Selecione uma lista disponível.");
  const filter = audienceFilter.parse(list.filter);
  const all = segmentAudience(await directory(org, filter, undefined, !exclusions), filter);
  const rows = all.filter((c) => c.status === "yes").map(toRecipient);
  return { rows, excluded: exclusions ? all.length - rows.length : null };
}

export async function getRecipient(org: string, contactId: string): Promise<Recipient | null> {
  const [c] = await directory(org, directoryFilter, [contactId], true);
  return c?.status === "yes" ? toRecipient(c) : null;
}

export async function canSendBatch(
  org: string,
  rows: Pick<Recipient, "contactId" | "email">[],
): Promise<Set<string>> {
  const contacts = await directory(
    org,
    directoryFilter,
    rows.map((c) => c.contactId),
    true,
  );
  const byId = new Map(contacts.map((c) => [c.contactId, c]));
  const allowed = new Set<string>();
  for (const row of rows) {
    const c = byId.get(row.contactId);
    if (c?.status === "yes" && c.email === row.email.trim().toLowerCase())
      allowed.add(c.contactId + ":" + c.email);
  }
  return allowed;
}

export async function canSendTo(org: string, contactId: string, email: string): Promise<boolean> {
  return (await getRecipient(org, contactId))?.email === email.trim().toLowerCase();
}

export async function suppress(
  org: string,
  email: string,
  reason: Reason,
  actor: string | null = null,
): Promise<void> {
  const hash = addressHash(normalizedEmail.parse(email));
  await getSql()`insert into email_marketing_suppressions(organization_id,address_hash,reason,recorded_by)
    values(${org},${hash},${reason},${actor}) on conflict do nothing`;
}

export async function setConsent(
  org: string,
  actor: string,
  q: Extract<Command, { op: "grant" | "withdraw" }>,
) {
  const sql = getSql();
  const [contact] = await directory(org, directoryFilter, [q.contactId]);
  if (!contact || contact.email !== q.email)
    throw new AudienceError("O e-mail do contato mudou. Abra a ficha atualizada.");
  if (q.op === "withdraw") return suppress(org, q.email, "unsubscribe", actor);
  if (contact.status !== "missing")
    throw new AudienceError("Este endereço já tem autorização ou está bloqueado para campanhas.");
  const hash = addressHash(q.email);
  const [grant] = await sql`insert into email_marketing_consents
    (organization_id,contact_id,address_hash,evidence_date,evidence_source,recorded_by)
    select ${org},${q.contactId},${hash},${q.evidence.date}::date,${JSON.stringify(encryptSecret(q.evidence.source))}::text::jsonb,${actor}
    where not exists(select 1 from email_marketing_suppressions where organization_id=${org} and address_hash=${hash})
    on conflict do nothing returning contact_id`;
  if (!grant) throw new AudienceError("A preferência mudou. Abra novamente a ficha.");
}

export async function audienceDetail(
  org: string,
  contactId: string,
  canEdit: boolean,
  showActivity = true,
): Promise<ContactDetail> {
  const sql = getSql();
  const [contact] = await directory(org, directoryFilter, [contactId]);
  if (!contact) throw new AudienceError("Contato indisponível.");
  const hash = addressHash(contact.email);
  const [grant] = await sql<{ source: EncryptedValue; day: string; at: string | Date }[]>`
    select evidence_source as source,to_char(evidence_date,'DD/MM/YYYY') as day,granted_at as at
    from email_marketing_consents where organization_id=${org} and contact_id=${contactId} and address_hash=${hash}`;
  const stops = await sql<
    { reason: Reason; at: string | Date }[]
  >`select reason,created_at as at from email_marketing_suppressions
    where organization_id=${org} and address_hash=${hash}`;
  const activity = !showActivity ? [] : await sql<{ at: string | Date; action: string; name: string }[]>`
    select e.at,e.action,c.name from email_marketing_jobs j
    join email_marketing_campaigns c on c.organization_id=j.organization_id and c.id=j.campaign_id
    cross join lateral(values
      (j.sent_at,'Envio'),(j.opened_at,'Abertura estimada'),(j.clicked_at,'Clique'),(j.unsubscribed_at,'Descadastro')
    ) as e(at,action)
    where j.organization_id=${org} and j.contact_id=${contactId} and e.at is not null order by e.at desc limit 12`;
  const events = [
    ...(grant
      ? [
          {
            at: new Date(grant.at).toISOString(),
            label: "Autorização de " + grant.day + " · " + decryptSecret(grant.source),
          },
        ]
      : []),
    ...stops.map((s) => ({
      at: new Date(s.at).toISOString(),
      label: reasonLabel[s.reason] + " · envio bloqueado",
    })),
    ...activity.map((a) => ({ at: new Date(a.at).toISOString(), label: a.action + " · " + a.name })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return { contact, canEdit, consented: !!grant && !stops.length, events };
}
