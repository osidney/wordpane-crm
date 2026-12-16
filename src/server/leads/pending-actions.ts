import { sql } from "drizzle-orm";
import { schema } from "@/lib/db";

// Read the queue and its optimistic version in the same statement.
export const additionalActions = sql`(
  select coalesce(json_agg(json_build_object(
    'id', a.id, 'nextAction', a.title, 'nextDue', to_char(a.due, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'nextOwner', a.owner_id, 'reminderMinutes', a.reminder_minutes
  ) order by a.due, a.id), '[]'::json)
  from lead_pending_action a
  where a.organization_id=${schema.lead.organizationId} and a.lead_id=${schema.lead.id}
)`;
