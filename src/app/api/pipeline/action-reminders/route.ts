import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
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
  return Response.json(reminders, { headers: { "Cache-Control": "private, no-store" } });
});

export const PATCH = withAuth(async (session, request: Request) => {
  const parsed = await parseBody(request, z.object({ id: z.string(), version: z.number().int().nonnegative() }));
  if (!parsed.ok) return parsed.response;
  const { id, version } = parsed.data;
  await getDb().update(lead).set({ reminderSeenVersion: version })
    .where(scoped(lead.organizationId, session.organizationId, eq(lead.id, id), eq(lead.nextVersion, version),
      eq(lead.nextOwner, assignedMember(session.organizationId, session.userId))));
  return new Response(null, { status: 204 });
});
