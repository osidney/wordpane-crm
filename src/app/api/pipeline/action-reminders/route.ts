import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { parseBody, withAuth } from "@/lib/api";
import { tasksEnabled } from "@/server/tasks/access";
import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

const { lead, member, contact } = schema;
function assignedMember(org: string, user: string) {
  return getDb().select({ id: member.id }).from(member)
    .where(scoped(member.organizationId, org, eq(member.userId, user)));
}

export const GET = withAuth(async session => {
  const reminders = await getDb()
    .select({ id: lead.id, version: lead.nextVersion, action: lead.nextAction, due: lead.nextDue, contact: contact.name })
    .from(lead).innerJoin(contact, and(eq(contact.id, lead.contactId), eq(contact.organizationId, lead.organizationId)))
    .where(scoped(lead.organizationId, session.organizationId,
      eq(lead.nextOwner, assignedMember(session.organizationId, session.userId)),
      sql`${lead.reminderSeenVersion} is distinct from ${lead.nextVersion}`,
      sql`${lead.nextDue} > (now() at time zone 'UTC')`,
      sql`${lead.nextDue} <= (now() at time zone 'UTC') + ${lead.reminderMinutes} * interval '1 minute'`
    )).orderBy(asc(lead.nextDue)).limit(10);
  const tasks = await tasksEnabled(session.organizationId) ? await getSql()
    `select t.id, t.revision version, t.title action, t.due_at due, 'Tarefa' contact, 'task' kind
     from crm_task t join member m on m.id=t.assignee_id and m.organization_id=t.organization_id
     where t.organization_id=${session.organizationId} and m.user_id=${session.userId} and t.status='open'
       and t.reminder_seen_at is null and t.due_at - t.reminder_minutes * interval '1 minute' <= now()
     order by t.due_at limit 10` : [];
  const items = [...reminders,...tasks].sort((a,b)=>new Date(a.due ?? 0).getTime()-new Date(b.due ?? 0).getTime());
  return Response.json(items, { headers: { "Cache-Control": "private, no-store" } });
});

export const PATCH = withAuth(async (session, request: Request) => {
  const parsed = await parseBody(request, z.object({ kind:z.literal("task").optional(), id: z.string(), version: z.number().int().nonnegative() }));
  if (!parsed.ok) return parsed.response;
  const { id, version } = parsed.data;
  if (parsed.data.kind === "task") {
    if (!z.string().uuid().safeParse(id).success || !await tasksEnabled(session.organizationId)) return new Response(null,{status:404});
    await getSql()`update crm_task t set reminder_seen_at=now() from member m
      where m.organization_id=t.organization_id and m.id=t.assignee_id and m.user_id=${session.userId}
      and t.organization_id=${session.organizationId} and t.id=${id} and t.revision=${version}
      and t.status='open' and t.reminder_seen_at is null and t.due_at - t.reminder_minutes * interval '1 minute' <= now()`;
    return new Response(null,{status:204});
  }
  await getDb().update(lead).set({ reminderSeenVersion: version })
    .where(scoped(lead.organizationId, session.organizationId, eq(lead.id, id), eq(lead.nextVersion, version),
      eq(lead.nextOwner, assignedMember(session.organizationId, session.userId))));
  return new Response(null, { status: 204 });
});
