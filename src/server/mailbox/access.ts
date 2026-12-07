import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";

export async function mailboxEnabled(org: string) {
  const [row] = await getSql()`select 1 from settings_module where organization_id=${org} and module='mailbox'`;
  return !!row;
}

export function mailboxAdmin(session: SessionContext) {
  return canConfigure(session.role) && canUseModule(session, "settings", true) && !needsConversationFilter(session);
}

export function mailboxScope(session: SessionContext, send = false) {
  const pg = getSql();
  if (session.role === "owner") return pg``;
  const box = pg("b");
  return pg`and exists(select 1 from crm_mailbox_member grant_row
    join member m on m.id=grant_row.member_id and m.organization_id=${box}.organization_id
    where grant_row.mailbox_id=${box}.id and m.user_id=${session.userId} and (${!send} or grant_row.can_send))`;
}

export async function mailboxes(session: SessionContext) {
  const pg = getSql();
  return pg`select b.id,b.name,b.email,b.active,b.synced_at as "syncedAt",b.sync_error as error,
         (${canUseModule(session,"mailbox",true)} ${mailboxScope(session,true)}) as "canSend"
    from crm_mailbox b
    where b.organization_id=${session.organizationId} and b.active ${mailboxScope(session)} order by b.name,b.id`;
}

export function threadUnread() {
  return getSql()`exists(select 1 from crm_mail_message unread_message
    where unread_message.thread_id=t.id and unread_message.mailbox_id=t.mailbox_id
      and unread_message.unread and unread_message.trashed_at is null)`;
}

export async function mailboxThread(session: SessionContext, threadId: string) {
  if (!canUseModule(session, "mailbox") || !await mailboxEnabled(session.organizationId)) return null;
  const [row] = await getSql()`select t.id,t.mailbox_id as mailbox,t.subject,${threadUnread()} as unread,t.archived,
      t.contact_id as "contactId",t.lead_id as "leadId",t.assignee_id as "assigneeId"
    from crm_mail_thread t join crm_mailbox b on b.id=t.mailbox_id and b.active
    where t.id=${threadId} and b.organization_id=${session.organizationId} ${mailboxScope(session)}
      and exists(select 1 from crm_mail_message msg where msg.thread_id=t.id
        and (msg.state not in ('draft','queued','cancelled') or msg.creator_id=${session.userId}))`;
  return row ?? null;
}
