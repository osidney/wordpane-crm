import { and, count, desc, eq, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import {
  TEAM_PAGE_SIZE, type TeamHistory, type TeamMessage, type TeamPeer, type teamRead, type teamSend,
} from "@/lib/team-messages";
import { publishTeamUpdate } from "@/server/events/bus";
import { profilePhoto } from "@/server/profile-photo";

const { member, user, teamMessage: message } = schema;
type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Person = { id: string; userId: string };

// crm_policy faz parte da migração 0093 e é opcional para os perfis padrão.
function active(org: string, write = false) {
  return scoped(member.organizationId, org, eq(member.teamInvitationPending, false),
    sql`(${member.role} = 'owner' or ${member}.crm_policy is null or
      ${member}.crm_policy #>> '{modules,inbox}' in ${write ? sql`('operate')` : sql`('operate','read')`})`);
}

async function viewer(tx: Transaction, session: SessionContext, write = false) {
  if (!canUseModule(session, "inbox", write)) return null;
  const [row] = await tx.select({ id: member.id, userId: member.userId }).from(member)
    .where(and(active(session.organizationId, write), eq(member.userId, session.userId)))
    .limit(1).for("share");
  return row ?? null;
}

// A sessão identifica um dos lados, inclusive para administradores. Os dois
// vínculos ficam estáveis até o commit (sem corrida com remoção ou revogação).
async function pair(tx: Transaction, session: SessionContext, peerId: string, write = false) {
  const me = await viewer(tx, session, write);
  if (!me || peerId === me.id) return null;
  const [peer] = await tx.select({ id: member.id, userId: member.userId }).from(member)
    .where(and(active(session.organizationId), eq(member.id, peerId), ne(member.userId, me.userId)))
    .for("share");
  return peer ? { me, peer } : null;
}

function between(org: string, me: string, peer: string | typeof member.id) {
  return scoped(message.organizationId, org, or(
    and(eq(message.senderId, me), eq(message.recipientId, peer)),
    and(eq(message.senderId, peer), eq(message.recipientId, me)),
  ));
}

function unread(org: string, me: string, peer: string | typeof member.id) {
  return scoped(message.organizationId, org,
    eq(message.recipientId, me), eq(message.senderId, peer), isNull(message.readAt));
}

export function teamUnread(session: SessionContext) {
  const org = session.organizationId;
  return getDb().transaction(async tx => {
    const me = await viewer(tx, session);
    if (!me) return null;
    const [row] = await tx.select({ total: count() }).from(message)
      .innerJoin(member, and(eq(member.id, message.senderId), active(org)))
      .where(unread(org, me.id, member.id));
    return row?.total ?? 0;
  });
}

export function teamPeers(session: SessionContext): Promise<TeamPeer[] | null> {
  const org = session.organizationId;
  return getDb().transaction(async tx => {
    const me = await viewer(tx, session);
    if (!me) return null;
    const last = tx.select({
      id: message.id, body: message.body, sender: message.senderId, at: message.sentAt,
    }).from(message).where(between(org, me.id, member.id))
      .orderBy(desc(message.id)).limit(1).as("recent");
    const rows = await tx.select({
      id: member.id, name: user.name, email: user.email, image: user.image,
      last: { body: last.body, sender: last.sender, at: last.at },
      unread: sql<number>`(select count(*)::int from ${message} where ${unread(org, me.id, member.id)})`,
    }).from(member)
      .innerJoin(user, eq(user.id, member.userId))
      .leftJoinLateral(last, sql`true`)
      .where(and(active(org), ne(member.userId, me.userId)))
      .orderBy(sql`${last.id} desc nulls last`, user.name, member.id);
    return rows.map(row => ({
      id: row.id, name: row.name, photo: profilePhoto(row.email, row.image), unread: row.unread,
      last: row.last ? {
        text: decryptSecret(row.last.body).slice(0, 160),
        mine: row.last.sender === me.id, sentAt: row.last.at.toISOString(),
      } : null,
    }));
  });
}

function serialize(row: typeof message.$inferSelect, me: string): TeamMessage {
  return {
    id: row.id, mine: row.senderId === me, text: decryptSecret(row.body),
    sentAt: row.sentAt.toISOString(), read: !!row.readAt,
  };
}

export function teamHistory(session: SessionContext, peer: string, before?: number): Promise<TeamHistory | null> {
  return getDb().transaction(async tx => {
    const participants = await pair(tx, session, peer);
    if (!participants) return null;
    const { me } = participants;
    const rows = await tx.select().from(message)
      .where(and(between(session.organizationId, me.id, peer), before ? lt(message.id, before) : undefined))
      .orderBy(desc(message.id)).limit(TEAM_PAGE_SIZE + 1);
    return {
      messages: rows.slice(0, TEAM_PAGE_SIZE).reverse().map(row => serialize(row, me.id)),
      more: rows.length > TEAM_PAGE_SIZE,
    };
  });
}

function notify(org: string, { me, peer }: { me: Person; peer: Person }) {
  publishTeamUpdate(org, me.userId);
  publishTeamUpdate(org, peer.userId);
}

export async function sendTeamMessage(session: SessionContext, input: z.infer<typeof teamSend>) {
  const org = session.organizationId;
  const result = await getDb().transaction(async tx => {
    const participants = await pair(tx, session, input.peer, true);
    if (!participants) return null;
    const { me, peer } = participants;
    const [inserted] = await tx.insert(message).values({
      organizationId: org, senderId: me.id, recipientId: peer.id,
      body: encryptSecret(input.text), clientId: input.clientId,
    }).onConflictDoNothing().returning();
    if (inserted) return { participants, message: serialize(inserted, me.id) };
    const [existing] = await tx.select().from(message)
      .where(scoped(message.organizationId, org, eq(message.senderId, me.id),
        eq(message.recipientId, peer.id), eq(message.clientId, input.clientId)));
    if (!existing || decryptSecret(existing.body) !== input.text) return null;
    return { participants: null, message: serialize(existing, me.id) };
  });
  if (result?.participants) notify(org, result.participants);
  return result?.message ?? null;
}

export async function readTeamMessages(session: SessionContext, input: z.infer<typeof teamRead>) {
  const org = session.organizationId;
  const result = await getDb().transaction(async tx => {
    const participants = await pair(tx, session, input.peer);
    if (!participants) return null;
    const changed = await tx.update(message).set({ readAt: sql`now()` })
      .where(and(unread(org, participants.me.id, input.peer), inArray(message.id, input.ids)))
      .returning({ id: message.id });
    return { participants, count: changed.length };
  });
  if (result?.count) notify(org, result.participants);
  return result?.count ?? null;
}
