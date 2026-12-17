import { createHash, randomUUID } from "node:crypto";
import { eq, isNull } from "drizzle-orm";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { getDb, getSql } from "@/lib/db";
import {
  conversation as c,
  contact as p,
  agentContactMemory as m,
} from "@/lib/db/schema";
import { scoped } from "@/lib/db/tenant";
import { isUazGroup } from "@/lib/uaz-account";
import { canReadContact, canReadConversation } from "@/server/access/scope";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";

export function memoryDigest(text:string) {
  return createHash("sha256").update(text).digest("hex");
}

async function lookup(org: string, thread: string) {
  const [row] = await getDb()
    .select({
      contact: p.id,
      identity: p.waIdentity,
      content: m.content,
      version: m.version,
      updated: m.updatedAt,
      active: c.aiEnabled,
      paused: p.aiPaused,
      handoff: c.handoffAt,
      archived: c.archived,
    })
    .from(c)
    .innerJoin(
      p,
      scoped(
        p.organizationId,
        org,
        eq(c.contactId, p.id),
        isNull(p.archivedAt),
      ),
    )
    .leftJoin(m, scoped(m.organizationId, org, eq(m.contactId, p.id)))
    .where(
      scoped(c.organizationId, org, eq(c.id, thread), eq(c.isTest, false)),
    );
  if (!row || isUazGroup(row.identity)) return null;
  return row;
}

// O chamador valida autorização de memória e histórico no perfil publicado.
export async function approvedMemory(
  org: string,
  thread: string,
): Promise<string | null> {
  const row = await lookup(org, thread);
  if (!row?.content || !row.active || row.paused || row.handoff || row.archived)
    return null;
  return decryptSecret(row.content);
}

export async function editableMemory(s: SessionContext, thread: string) {
  if (
    !canUseModule(s, "inbox", true) ||
    !canUseModule(s, "contacts", true) ||
    !(await canReadConversation(s, thread))
  )
    return null;
  const org = s.organizationId;
  const row = await lookup(org, thread);
  if (!row || !(await canReadContact(s, row.contact))) return null;
  const [turn] =
    await getSql()`select left(result->>'summary',600) summary from agent_turn
 where organization_id=${org} and conversation_id=${thread} and state in ('sent','approved')
 and created_at>coalesce(${row.updated?.toISOString() ?? null}::timestamptz,'-infinity'::timestamptz)
 and nullif(trim(result->>'summary'),'') is not null order by created_at desc limit 1`;
  return {
    contact: row.contact,
    version: row.version,
    text: row.content ? decryptSecret(row.content) : "",
    updated: row.updated,
    suggestion: turn?.summary ?? "",
  };
}

export async function writeMemory(
  s: SessionContext,
  thread: string,
  contact: string,
  version: string | null,
  text: string | null,
) {
  const info = await editableMemory(s, thread);
  if (!info) return "denied";
  if (info.contact !== contact || info.version !== version) return "conflict";
  const values = {
    version: randomUUID(),
    approvedBy: s.userId,
    content: text ? encryptSecret(text) : null,
    updatedAt: new Date(),
  };
  const org = s.organizationId;
  const db = getDb();
  // A versão continua após apagar o conteúdo, impedindo que uma aba antiga o restaure.
  const result = version
    ? await db
        .update(m)
        .set(values)
        .where(
          scoped(
            m.organizationId,
            org,
            eq(m.contactId, contact),
            eq(m.version, version),
          ),
        )
        .returning({ id: m.version })
    : await db
        .insert(m)
        .values({ ...values, organizationId: org, contactId: contact })
        .onConflictDoNothing()
        .returning({ id: m.version });
  return result.length ? "saved" : "conflict";
}
