import { requestServiceName } from "./service-scope";
import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { portalEnabled } from "./access";
import type { PortalRow } from "@/lib/portal-inbox";
export async function portalVisible(s: SessionContext) {
  return (
    canUseModule(s, "inbox") &&
    !needsConversationFilter(s) &&
    (await portalEnabled(s.organizationId))
  );
}
export async function portalRows(
  s: SessionContext,
  limit: number,
  selected: string | null = null,
  alerts = false,
  team = false,
) {
  const sql = getSql(),
    org = s.organizationId;
  return sql<PortalRow[]>`
 select r.id,r.title,${requestServiceName(sql)},coalesce(nullif(c.name,''),'Cliente') as name,r.status,r.assignee_id as "assigneeId",
 r.updated_at as time,m.id as "lastId",m.author,coalesce(nullif(left(m.body,160),''),m.attachment_name,'Anexo') preview,
 (m.author='customer' and seen.message_id is distinct from m.id) as unread
 from customer_portal_request r
 join contact c on c.organization_id=r.organization_id and c.id=r.contact_id
 join member u on u.organization_id=r.organization_id and u.user_id=${s.userId}
 join lateral (select id,author,body,attachment_name from customer_portal_message
 where organization_id=r.organization_id and request_id=r.id order by created_at desc,id desc limit 1) m on true
 left join customer_portal_seen seen on seen.organization_id=r.organization_id and seen.request_id=r.id and seen.member_id=u.id
 where r.organization_id=${org}
 ${alerts ? sql`and r.status in ('open','progress') and (${team} or r.assignee_id is null or r.assignee_id=u.id)` : sql``}
 order by ${selected ? sql`(r.id=${selected}) desc,` : sql``} r.updated_at desc,r.id limit ${limit}`;
}
export async function portalStats(org: string) {
  const [stats] =
    await getSql()`select count(*) filter(where status in ('open','progress'))::int pending,
 count(*) filter(where status='waiting')::int waiting,
 count(*) filter(where created_at>=now()-interval '30 days')::int opened,
 count(*) filter(where status='resolved' and created_at>=now()-interval '30 days')::int resolved
 from customer_portal_request where organization_id=${org}`;
  return stats!;
}
