import { eq,lt } from "drizzle-orm";
import { getDb,schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import type { ZernioThread } from "@/lib/zernio-inbox";
type Thread = Omit<ZernioThread,"proof">;
const table = schema.archivedEmail;
export function restoreEmail(org:string,mailbox:string,id:string) {
  return getDb().delete(table).where(scoped(table.organizationId,org,eq(table.mailbox,mailbox),eq(table.threadId,id)));
}
export async function emailArchiveState(org:string,mailbox:string,items:Thread[],firstPage:boolean,removed:string[]) {
  const stored = await getDb().select().from(table).where(scoped(table.organizationId,org,eq(table.mailbox,mailbox)));
  const archived = new Map(stored.map(row=>[row.threadId,row]));
  const rows:Thread[]=[];
  for (const item of items) {
    const row=archived.get(item.id);
    const received=Date.parse(item.receivedAt ?? "");
    const reopened=row && received>row.receivedAt.getTime();
    if (reopened) await getDb().delete(table).where(scoped(table.organizationId,org,eq(table.mailbox,mailbox),eq(table.threadId,item.id),lt(table.receivedAt,new Date(received))));
    archived.delete(item.id);
    rows.push({...item,archived:Boolean(row && !reopened)});
  }
  if(firstPage) for (const row of archived.values()) {
    if(!removed.includes(row.threadId)) rows.push({...row.snapshot,archived:true});
  }
  return rows;
}
