import { and, eq, sql } from "drizzle-orm";
import { canUseModule, hasConversationPolicy, type CrmPolicy } from "@/lib/auth/crm-access";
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

// A caixa de e-mail da Zernio não suporta o filtro de conversas da caixa nativa.
// Use a mesma regra da página tanto no seletor quanto na transferência.
export function emailRecipientFields(org: string) {
  return {
    role: member.role,
    policy: sql<CrmPolicy | null>`${member}.crm_policy`,
    confidential: sql<boolean>`exists(select 1 from conversation c
      where c.organization_id=${org} and c.crm_confidential)`,
  };
}

export function canReceiveInboxEmail(row: {
  id: string; role?: string; policy?: CrmPolicy | null; confidential?: boolean;
}) {
  if (!row.role || row.policy === undefined || row.confidential === undefined) return false;
  return !hasConversationPolicy({
    role: row.role,
    access: { memberId: row.id, policy: row.policy, confidential: row.confidential },
  });
}

export async function viewer(tx: Transaction, session: SessionContext, write = false) {
  if (!canUseModule(session, "inbox", write)) return null;
  const [row] = await tx.select({ id: member.id, userId: member.userId }).from(member)
    .where(and(active(session.organizationId, write), eq(member.userId, session.userId)))
    .limit(1).for("share");
  return row ?? null;
}
