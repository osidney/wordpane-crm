import { eq, sql } from "drizzle-orm";
import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { newId } from "@/lib/db/ids";
import { defaultSync, type SyncPolicy } from "@/lib/uaz-sync";
import { uazIdentity } from "@/lib/uaz-account";
import { publish } from "@/server/events/bus";
import {
  findWhatsappContact,
  getOrCreateContactByIdentity,
} from "@/server/inbox/identity";
import { whatsappNumbers } from "@/server/inbox/whatsapp-number";
import { createLeadForContact } from "@/server/inbox/lead-activity";
import type { inboundUaz } from "./webhook";
import { UazapiError } from "./client";

type Incoming = NonNullable<ReturnType<typeof inboundUaz>>;
const accounts = schema.uazapiCredentials;
const filter = (org: string, key: string) =>
  scoped(
    accounts.organizationId,
    org,
    eq(accounts.accountKey, key),
    eq(accounts.active, true),
  );
const eligible = (
  org: string,
  key: string,
) => sql`m.organization_id=${org} and not m.team_invitation_pending
  and crm_can_use_connection(m.organization_id,${"whatsapp:" + key},m.id)`;

export async function syncOptions(org: string, key: string) {
  const pg = getSql();
  const [account] = await getDb()
    .select({ policy: accounts.syncPolicy })
    .from(accounts)
    .where(filter(org, key));
  if (!account) throw new UazapiError(404, "Conexão não encontrada.");
  const [stages, members, grants] = await Promise.all([
    pg`select s.id,s.name,coalesce(f.name,'Principal') as funnel from pipeline_stage s
      left join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id
      where s.organization_id=${org} and s.kind='open' order by f.name,s.position`,
    getDb().execute(
      sql`select m.id,u.name from member m join "user" u on u.id=m.user_id where ${eligible(org, key)} order by u.name`,
    ),
    pg`select distinct c.id,c.name,c.phone from uaz_sync_grant g join contact c on c.id=g.contact_id and c.organization_id=g.organization_id
      where g.organization_id=${org} and g.account_key=${key} order by c.name`,
  ]);
  return { policy: account.policy ?? defaultSync, stages, members, grants };
}

export async function saveSync(org: string, key: string, policy: SyncPolicy) {
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(accounts)
      .where(filter(org, key))
      .for("update");
    if (!row) throw new UazapiError(404, "Conexão não encontrada.");
    if (row.groupsEnabled && policy.mode !== "full")
      throw new UazapiError(
        409,
        "Desative os grupos antes de restringir a sincronização.",
      );
    if (
      policy.mode === "selective" &&
      policy.stageId &&
      !(
        await tx.execute(
          sql`select 1 from pipeline_stage where organization_id=${org} and id=${policy.stageId} and kind='open'`,
        )
      ).length
    )
      throw new UazapiError(422, "Selecione uma etapa aberta.");
    if (
      policy.mode === "selective" &&
      policy.assigneeId &&
      !(
        await tx.execute(
          sql`select 1 from member m where ${eligible(org, key)} and m.id=${policy.assigneeId}`,
        )
      ).length
    )
      throw new UazapiError(
        422,
        "Escolha um responsável com acesso à conexão.",
      );
    const previous = row.syncPolicy ?? defaultSync;
    const reset = previous.mode !== policy.mode;
    const commandsChanged = previous.start !== policy.start || previous.stop !== policy.stop;
    if (reset)
      await tx.execute(
        sql`delete from uaz_sync_grant where organization_id=${org} and account_key=${key}`,
      );
    await tx
      .update(accounts)
      .set({ syncPolicy: policy, ...(reset || commandsChanged ? { syncSince: new Date() } : {}) })
      .where(filter(org, key));
    return { ok: true };
  });
}

export async function revokeSync(org: string, key: string, id: string) {
  await getSql()`update uaz_sync_grant set contact_id=null,changed_at=greatest(changed_at, floor(extract(epoch from now())*1000)::bigint)
    where organization_id=${org} and account_key=${key} and contact_id=${id}`;
  return { ok: true };
}

function address(key: string, m: Incoming) {
  return m.identity.phone
    ? uazIdentity(key, whatsappNumbers(m.identity.phone)[0]!)
    : m.identity.identity;
}

// Only authenticated device text can change the grant. Never ingest the control message.
export async function acceptSync(
  org: string,
  key: string,
  m: Incoming,
  policy: SyncPolicy,
  since: Date | null,
  name?: string | null,
) {
  if (m.timeMs <= (since?.getTime() ?? 0)) return false;
  if (policy.mode === "full") return true;
  if (m.group) return false;
  if (policy.mode === "registered") {
    const contact = await findWhatsappContact(org, m.identity);
    return (
      !!contact &&
      !contact.archivedAt &&
      contact.createdAt.getTime() <= m.timeMs
    );
  }
  if (policy.mode !== "selective") return false;
  const identity = address(key, m);
  const command =
    m.fromMe && (m.text === policy.start || m.text === policy.stop);
  if (!command) {
    const [grant] =
      await getSql()`select c.id from uaz_sync_grant g join contact c on c.organization_id=g.organization_id and c.id=g.contact_id
      where g.organization_id=${org} and g.account_key=${key} and g.identity=${identity}
      and c.archived_at is null and g.changed_at < ${m.timeMs}`;
    return (
      !!grant && (await findWhatsappContact(org, m.identity))?.id === grant.id
    );
  }
  if (!m.deviceText || m.timeMs > Date.now() + 60000) return false;
  const start = m.text === policy.start;
  const result = await getDb().transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(accounts)
      .where(filter(org, key))
      .for("update");
    if (
      !row ||
      row.syncPolicy?.mode !== "selective" ||
      m.timeMs <= (row.syncSince?.getTime() ?? 0)
    )
      return;
    const current = row.syncPolicy;
    if (m.text !== (start ? current.start : current.stop)) return;
    const [old] = await tx.execute<{
      changed_at: string;
      contact_id: string | null;
    }>(sql`
      select changed_at,contact_id from uaz_sync_grant where organization_id=${org} and account_key=${key} and identity=${identity} for update`);
    if (
      old &&
      (Number(old.changed_at) > m.timeMs ||
        (Number(old.changed_at) === m.timeMs && (start || !old.contact_id)))
    )
      return;
    if (!start || old?.contact_id) {
      await tx.execute(sql`insert into uaz_sync_grant(organization_id,account_key,identity,changed_at,contact_id)
        values(${org},${key},${identity},${m.timeMs},${start ? old?.contact_id : null})
        on conflict(organization_id,account_key,identity) do update set changed_at=excluded.changed_at,contact_id=excluded.contact_id`);
      return;
    }
    const { contact } = await getOrCreateContactByIdentity(
      org,
      { ...m.identity, profileName: name?.trim().slice(0, 250) || null },
      tx,
    );
    const [member] = current.assigneeId
      ? await tx.execute<{ id: string }>(
          sql`select m.id from member m where ${eligible(org, key)} and m.id=${current.assigneeId}`,
        )
      : [];
    const [stage] = current.stageId
      ? await tx.execute<{ id: string }>(
          sql`select id from pipeline_stage where organization_id=${org} and id=${current.stageId} and kind='open' for share`,
        )
      : [];
    const at = new Date(m.timeMs);
    const conv = schema.conversation;
    const changes = {
      archived: false,
      updatedAt: new Date(),
      ...(member ? { assigneeId: member.id } : {}),
      ...(!current.ai
        ? {
            aiEnabled: false,
            aiPausedUntil: null,
            handoffAt: null,
            handoffReason: null,
          }
        : {}),
    };
    const [created] = await tx
      .insert(conv)
      .values({
        id: newId("conversation"),
        organizationId: org,
        contactId: contact.id,
        aiEnabled: current.ai && !contact.aiPaused,
        lastMessageAt: at,
        ...changes,
      })
      .onConflictDoNothing()
      .returning();
    const chat =
      created ??
      (
        await tx
          .update(conv)
          .set(changes)
          .where(
            scoped(
              conv.organizationId,
              org,
              eq(conv.contactId, contact.id),
              eq(conv.isTest, false),
            ),
          )
          .returning()
      )[0];
    if (!chat) throw new Error("Conversa indisponível.");
    const lead = await createLeadForContact(
      { organizationId: org, contactId: contact.id, stageId: stage?.id, at },
      tx,
    );
    await tx.execute(sql`insert into uaz_sync_grant(organization_id,account_key,identity,changed_at,contact_id)
      values(${org},${key},${identity},${m.timeMs},${contact.id})
      on conflict(organization_id,account_key,identity) do update set changed_at=excluded.changed_at,contact_id=excluded.contact_id`);
    return { id: chat.id, lead };
  });
  if (result) {
    publish(org, {
      type: "conversation.updated",
      data: { conversation: { id: result.id } },
    });
    if (result.lead) publish(org, { type: "lead.created", data: {} });
  }
  return false;
}
