import { and, eq, sql } from "drizzle-orm";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

const { member } = schema;
export type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
export type Person = { id: string; userId: string };

// crm_policy faz parte da migração 0093 e é opcional para os perfis padrão.
export function active(org: string, write = false) {
  return scoped(member.organizationId, org, eq(member.teamInvitationPending, false),
    sql`(${member.role} = 'owner' or ${member}.crm_policy is null or
      ${member}.crm_policy #>> '{modules,inbox}' in ${write ? sql`('operate')` : sql`('operate','read')`})`);
}

export async function viewer(tx: Transaction, session: SessionContext, write = false) {
  if (!canUseModule(session, "inbox", write)) return null;
  const [row] = await tx.select({ id: member.id, userId: member.userId }).from(member)
    .where(and(active(session.organizationId, write), eq(member.userId, session.userId)))
    .limit(1).for("share");
  return row ?? null;
}
