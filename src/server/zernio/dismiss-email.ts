import { createHash } from "node:crypto";
import { inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

const table = schema.dismissedEmailThread;
function threadKey(accountId: string, id: string) {
  return createHash("sha256").update(JSON.stringify([accountId, id])).digest("hex");
}

export async function dismissEmail(organizationId: string, accountId: string, id: string) {
  const [row] = await getDb().insert(table).values({ organizationId, threadKey: threadKey(accountId, id) })
    .onConflictDoUpdate({ target: [table.organizationId, table.threadKey], set: { dismissedAt: sql`now()` } })
    .returning({ dismissedAt: table.dismissedAt });
  return row!.dismissedAt;
}

export async function visibleEmails<T extends { id: string; time?: string }>(
  org: string, accountId: string, items: T[],
) {
  if (!items.length) return { items, removed: [] };
  const keys = items.map(item => threadKey(accountId, item.id));
  const records = await getDb().select().from(table)
    .where(scoped(table.organizationId, org, inArray(table.threadKey, keys)));
  const cutoffs = new Map(records.map(row => [row.threadKey, row.dismissedAt.getTime()]));
  const removed: string[] = [];
  const visible = items.filter((item, index) => {
    const cutoff = cutoffs.get(keys[index]!);
    if (cutoff === undefined || Date.parse(item.time ?? "") > cutoff) return true;
    removed.push(item.id);
    return false;
  });
  return { items: visible, removed };
}
