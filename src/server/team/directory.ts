import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import type { TeamDirectory } from "@/lib/work-queue";

export async function teamDirectory(org: string, userId: string): Promise<TeamDirectory> {
  const { member, user } = schema;
  const rows = await getDb().select({ id: member.id, name: user.name, userId: user.id })
    .from(member).innerJoin(user, eq(user.id, member.userId))
    .where(scoped(member.organizationId, org)).orderBy(asc(user.name));
  return { current: rows.find(row => row.userId === userId)?.id ?? "",
    members: rows.map(({id, name}) => ({id, name})) };
}
