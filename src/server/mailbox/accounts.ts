import { randomUUID } from "node:crypto";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import type { MailboxSettings } from "@/lib/mailbox";
import { MailboxError, verifyMailbox } from "./transport";

export async function mailboxSettingsView(org: string) {
  const pg = getSql();
  const [accounts, team] = await Promise.all([
    pg`select id,name,email,active,synced_at as "syncedAt",sync_error as error,
        coalesce((select jsonb_agg(jsonb_build_object('memberId',member_id,'canSend',can_send))
        from crm_mailbox_member where mailbox_id=b.id),'[]') as grants
      from crm_mailbox b where organization_id=${org} order by name`,
    pg`select m.id, u.name, u.email from member m join "user" u on u.id=m.user_id
      where m.organization_id=${org} order by u.name`,
  ]);
  return { accounts, team };
}

export async function mailboxGrants(org: string, id: string, grants: MailboxSettings["grants"], active: boolean) {
  return getSql().begin(async tx => {
    const [updated] = await tx`update crm_mailbox set active=${active},next_sync=now()
      where organization_id=${org} and id=${id} returning id`;
    if (!updated) throw new MailboxError("Conta de e-mail indisponível.",404);
    await tx`delete from crm_mailbox_member where mailbox_id=${id}`;
    for (const grant of grants) {
      await tx`insert into crm_mailbox_member (mailbox_id,member_id,can_send)
        select ${id},id,${grant.canSend} from member where id=${grant.memberId} and organization_id=${org}
        on conflict(mailbox_id,member_id) do nothing`;
    }
  });
}

export async function connectMailbox(org: string, input: MailboxSettings) {
  const pg = getSql();
  const credentials = { imap: input.imap, smtp: input.smtp };
  try { await verifyMailbox(credentials); }
  catch (error) {
    if (error instanceof MailboxError) throw error;
    throw new MailboxError("Não foi possível conectar por IMAP e SMTP. Confira os servidores, a autenticação e a saída de rede.");
  }
  const [account] = await pg`insert into crm_mailbox(id,organization_id,name,email,credentials,signature,history_days)
    values(${randomUUID()},${org},${input.name},${input.email},${JSON.stringify(encryptSecret(JSON.stringify(credentials)))}::text::jsonb,${input.signature},${input.historyDays})
    on conflict(organization_id,email) do update set name=excluded.name, credentials=excluded.credentials, signature=excluded.signature,
      history_days=excluded.history_days, cursors=case when crm_mailbox.history_days < excluded.history_days then '{}'::jsonb else crm_mailbox.cursors end,
      sync_lease=null, next_sync=now(),sync_error=null
    returning id,active`;
  if (!account) throw new MailboxError("Não foi possível guardar a conta.");
  await mailboxGrants(org, account.id, input.grants, true);
}
