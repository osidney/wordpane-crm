import type { ISql } from "postgres";
import { sql } from "drizzle-orm";
import { getSql } from "@/lib/db";
import { accessSchema, canUseModule, needsConversationFilter, type CrmAccess } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";

export async function readCrmAccess(org: string, userId: string): Promise<CrmAccess> {
  const [row] = await getSql()<{ id: string; policy: unknown; confidential: boolean; connection_limited: boolean }[]>`
    select id, crm_policy as policy,
      exists(select 1 from conversation where organization_id = ${org} and crm_confidential) confidential,
      exists(select 1 from crm_connection_access a
        where a.organization_id=m.organization_id
          and not crm_can_use_connection(m.organization_id,a.connection_key,m.id)) connection_limited
    from member m where m.organization_id = ${org} and m.user_id = ${userId}`;
  if (!row) throw new Error("Membro indisponível.");
  return {
    memberId: row.id,
    policy: row.policy === null ? null : accessSchema.parse(row.policy),
    confidential: row.confidential,
    connectionLimited: row.connection_limited,
  };
}

export function conversationScope(session: SessionContext | undefined, alias = "conversation") {
  if (!session || !needsConversationFilter(session)) return undefined;
  const { memberId, policy } = session.access!;
  return sql`crm_can_read_conversation(${sql.identifier(alias)}, ${memberId}, ${policy?.scope ?? "all"}, ${policy?.triage ?? true})`;
}

export function contactScope(session: SessionContext | undefined, alias = "contact") {
  const chat = conversationScope(session, "access_chat");
  if (!chat) return undefined;
  const contact = sql.identifier(alias);
  return sql`crm_can_use_connection(${contact}.organization_id,
    crm_contact_connection(${contact}.channel,${contact}.wa_identity),${session!.access!.memberId}) and not exists (
    select 1 from conversation access_chat where access_chat.organization_id = ${contact}.organization_id
      and access_chat.contact_id = ${contact}.id and not access_chat.is_test and not ${chat}
  )`;
}

export async function canReadConversation(session: SessionContext, id: string) {
  if (!needsConversationFilter(session)) return true;
  const { memberId, policy } = session.access!;
  const [row] = await getSql()`select id from conversation c
    where c.organization_id = ${session.organizationId} and c.id = ${id} and not c.is_test
      and crm_can_read_conversation(c, ${memberId}, ${policy?.scope ?? "all"}, ${policy?.triage ?? true})`;
  return !!row;
}

export async function canReadContact(session: SessionContext, id: string) {
  if (!needsConversationFilter(session)) return true;
  const { memberId, policy } = session.access!;
  const [row] = await getSql()`select crm_can_read_contact(${session.organizationId},${id},${memberId},
      ${policy?.scope ?? "all"},${policy?.triage ?? true}) allowed`;
  return row?.allowed === true;
}

export function nativeVisibility(pg: ISql, session: SessionContext, alias: string) {
  if (!needsConversationFilter(session)) return pg``;
  const { memberId, policy } = session.access!;
  return pg`and crm_can_read_conversation(${pg(alias)}, ${memberId}, ${policy?.scope ?? "all"}, ${policy?.triage ?? true})`;
}

const linksByModule = {
  project: "projects", projectMilestone: "projects",
  contact: "contacts", conversation: "inbox", message: "inbox", lead: "pipeline",
  booking: "calendar", charge: "finance", campaign: "campaigns", prospect: "prospecting",
  nativeMail: "mailbox", emailThread: "inbox", emailMessage: "inbox",
} as const;

type LinkViewer = Pick<SessionContext, "role" | "access">;

export function linkModuleVisible(session: LinkViewer, kind: string) {
  const section = linksByModule[kind as keyof typeof linksByModule];
  return !!section && canUseModule(session, section);
}

export function taskVisibility(pg: ISql, session: LinkViewer | undefined, alias = "t") {
  if (!session?.access || (!session.access.policy && !needsConversationFilter(session))) return pg``;
  const { memberId, policy } = session.access;
  const allowed = Object.keys(linksByModule).filter(kind => linkModuleVisible(session, kind));
  const scope = needsConversationFilter(session) ? policy?.scope ?? "all" : "";
  return pg`and crm_can_read_task(${pg(alias)}, ${memberId}, ${scope}, ${policy?.triage ?? true}, ${pg.array(allowed)}::text[])`;
}

export function nativeLinkFilter(pg: ISql, session: SessionContext | undefined, kind: string, alias = "item") {
  if (!session || !needsConversationFilter(session)) return pg``;
  const { memberId, policy } = session.access!;
  return pg`and crm_can_read_link(${session.organizationId}, ${kind}, ${pg(alias)}.id, ${memberId}, ${policy?.scope ?? "all"}, ${policy?.triage ?? true})`;
}

export async function canReadBooking(session: SessionContext, id: string) {
  if (!needsConversationFilter(session)) return true;
  const { memberId, policy } = session.access!;
  const [row] = await getSql()`select crm_can_read_link(${session.organizationId}, 'booking', ${id}, ${memberId}, ${policy?.scope ?? "all"}, ${policy?.triage ?? true}) allowed`;
  return row?.allowed === true;
}

export function bookingScope(session: SessionContext | undefined) {
  if (!session || !needsConversationFilter(session)) return undefined;
  const { memberId, policy } = session.access!;
  return sql`crm_can_read_link(booking.organization_id, 'booking', booking.id, ${memberId}, ${policy?.scope ?? "all"}, ${policy?.triage ?? true})`;
}

export function scheduledChatScope(session: SessionContext | undefined) {
  const scope = conversationScope(session, "access_chat");
  if (!scope) return undefined;
  return sql`exists (
    select 1 from conversation access_chat where access_chat.organization_id = scheduled_chat.organization_id
      and access_chat.id = scheduled_chat.conversation_id and not access_chat.is_test and ${scope}
  )`;
}
