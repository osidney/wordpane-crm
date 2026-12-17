import { canReadConversation } from "@/server/access/scope";
import { getSql } from "@/lib/db";
import { selectedBusinesses, businessSummary } from "@/lib/agent-business";
import type { Decision } from "@/lib/agent-team";
import { publisher } from "./team-actions";
import { conversationBusinessRecords } from "@/server/verticals/conversation";

export async function businessContext(
  org: string,
  revision: number,
  id: string,
  d: Decision,
) {
  const modules = selectedBusinesses(d);
  if (!modules.length) return;
  const actor = await publisher(org, revision);
  if (!(await canReadConversation(actor, id))) return;
  const [record] =
    await getSql()`select c.contact_id from conversation c join contact p on p.id=c.contact_id and p.organization_id=c.organization_id where c.organization_id=${org} and c.id=${id} and not c.is_test and not c.archived and p.archived_at is null`;
  if (!record) return;
  return businessSummary(
    await conversationBusinessRecords(actor, record.contact_id, modules),
    modules,
  );
}
