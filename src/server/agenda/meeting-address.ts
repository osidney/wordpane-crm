import { eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { contactProfileDetail } from "@/server/contact-profile";

// Meeting links belong to the attendee. A billing address may be a finance department.
export async function readMeetingAddress(org: string, contactId: string) {
  const c = schema.contact;
  const [row] = await getDb()
    .select({
      id: c.id,
      name: c.name,
      phone: c.phone,
      notes: c.notes,
      aiPaused: c.aiPaused,
      directoryProfile: c.directoryProfile,
      ficha: c.ficha,
    })
    .from(c)
    .where(scoped(c.organizationId, org, eq(c.id, contactId), isNull(c.archivedAt)));
  return row ? contactProfileDetail(row).profile.email?.trim() || undefined : undefined;
}
