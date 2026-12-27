import { and, count, desc, eq, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import type { SessionContext } from "@/lib/auth/session";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { TEAM_PAGE_SIZE, type TeamGroup, type TeamHistory, type TeamMessage } from "@/lib/team-messages";
import { publishTeamUpdate } from "@/server/events/bus";
import { profilePhoto } from "@/server/profile-photo";
import { active, viewer, type Person, type Transaction } from "./access";

const {
  member, user, teamGroup: group, teamGroupMember: membership,
  teamGroupMessage: message, teamGroupRead: receipt,
} = schema;

function myGroups(org: string, me: string) {
  return scoped(membership.organizationId, org, eq(membership.memberId, me));
}

// O vínculo com a empresa e a participação no grupo ficam estáveis até o commit.
async function participant(tx: Transaction, session: SessionContext, groupId: string, write = false) {
  const me = await viewer(tx, session, write);
  if (!me) return null;
  const [entry] = await tx.select({ id: membership.memberId }).from(membership)
    .where(and(myGroups(session.organizationId, me.id), eq(membership.groupId, groupId))).for("share");
  return entry ? me : null;
}

function myReceipt(org: string, me: string) {
  return scoped(receipt.organizationId, org, eq(receipt.memberId, me),
    eq(receipt.groupId, message.groupId), eq(receipt.messageId, message.id));
}

function unreadCounts(tx: Transaction, org: string, me: string) {
  return tx.select({ groupId: message.groupId, unread: count().as("unread") }).from(message)
    .innerJoin(membership, and(myGroups(org, me), eq(membership.groupId, message.groupId)))
    .leftJoin(receipt, myReceipt(org, me))
    .where(scoped(message.organizationId, org, ne(message.senderId, me), isNull(receipt.messageId)))
    .groupBy(message.groupId);
}

export function teamGroupUnread(session: SessionContext): Promise<number | null> {
  return getDb().transaction(async tx => {
    const me = await viewer(tx, session);
    if (!me) return null;
    const rows = await unreadCounts(tx, session.organizationId, me.id);
    return rows.reduce((total, row) => total + row.unread, 0);
  });
}

function sender(org: string) {
  return scoped(member.organizationId, org, eq(member.id, message.senderId));
}

export function teamGroups(session: SessionContext): Promise<TeamGroup[] | null> {
  const org = session.organizationId;
  return getDb().transaction(async tx => {
    const me = await viewer(tx, session);
    if (!me) return null;
    const counts = unreadCounts(tx, org, me.id).as("unread_counts");
    const last = tx.select({
      body: message.body, sender: message.senderId, at: message.sentAt, senderName: user.name,
    }).from(message)
      .innerJoin(member, sender(org)).innerJoin(user, eq(user.id, member.userId))
      .where(scoped(message.organizationId, org, eq(message.groupId, group.id)))
      .orderBy(desc(message.id)).limit(1).as("recent");

    const rows = await tx.select({
      id: group.id, name: group.name, createdAt: group.createdAt, unread: counts.unread,
      last: { body: last.body, sender: last.sender, at: last.at, senderName: last.senderName },
    }).from(group)
      .innerJoin(membership, and(myGroups(org, me.id), eq(membership.groupId, group.id)))
      .leftJoin(counts, eq(counts.groupId, group.id))
      .leftJoinLateral(last, sql`true`)
      .where(scoped(group.organizationId, org))
      .orderBy(desc(sql`coalesce(${last.at}, ${group.createdAt})`), group.id);
    if (!rows.length) return [];

    const people = await tx.select({
      groupId: membership.groupId, id: member.id, name: user.name, email: user.email, image: user.image,
    }).from(membership)
      .innerJoin(member, and(active(org), eq(member.id, membership.memberId)))
      .innerJoin(user, eq(user.id, member.userId))
      .where(scoped(membership.organizationId, org, inArray(membership.groupId, rows.map(row => row.id))))
      .orderBy(user.name, member.id);
    const byGroup = new Map<string, TeamGroup["members"]>();
    for (const person of people) {
      const members = byGroup.get(person.groupId) ?? [];
      members.push({ id: person.id, name: person.name, photo: profilePhoto(person.email, person.image) });
      byGroup.set(person.groupId, members);
    }
    return rows.map(row => ({
      id: row.id, name: row.name, createdAt: row.createdAt.toISOString(),
      unread: row.unread ?? 0, members: byGroup.get(row.id) ?? [],
      last: row.last ? {
        senderName: row.last.senderName, mine: row.last.sender === me.id,
        text: decryptSecret(row.last.body).slice(0, 160), sentAt: row.last.at.toISOString(),
      } : null,
    }));
  });
}

function notify(org: string, people: Person[]) {
  for (const person of people) publishTeamUpdate(org, person.userId);
}

export async function createTeamGroup(
  session: SessionContext, input: { name: string; memberIds: string[]; clientId: string },
): Promise<{ id: string } | null> {
  const org = session.organizationId;
  const ids = new Set(input.memberIds);
  if (!ids.size || ids.size > 99 || ids.size !== input.memberIds.length) return null;
  const result = await getDb().transaction(async tx => {
    const me = await viewer(tx, session, true);
    if (!me || ids.has(me.id)) return null;
    const others = await tx.select({ id: member.id, userId: member.userId }).from(member)
      .where(and(active(org), inArray(member.id, input.memberIds), ne(member.userId, me.userId)))
      .for("share");
    if (others.length !== ids.size) return null;

    const [created] = await tx.insert(group).values({
      organizationId: org, name: input.name, creatorId: me.id, clientId: input.clientId,
    }).onConflictDoNothing().returning({ id: group.id });
    if (created) {
      const people = [me, ...others];
      await tx.insert(membership).values(people.map(person => ({
        organizationId: org, groupId: created.id, memberId: person.id,
      })));
      return { id: created.id, people };
    }

    // Uma repetição só é válida se o nome e os participantes forem os mesmos.
    const [existing] = await tx.select({ id: group.id }).from(group)
      .where(scoped(group.organizationId, org, eq(group.creatorId, me.id),
        eq(group.clientId, input.clientId), eq(group.name, input.name)));
    if (!existing) return null;
    const current = await tx.select({ id: membership.memberId }).from(membership)
      .where(scoped(membership.organizationId, org, eq(membership.groupId, existing.id)));
    if (current.length !== ids.size + 1 || !current.every(p => p.id === me.id || ids.has(p.id))) return null;
    return { id: existing.id, people: [] };
  });
  if (!result) return null;
  notify(org, result.people);
  return { id: result.id };
}

function serialize(row: typeof message.$inferSelect, me: string, senderName: string, read = false): TeamMessage {
  return {
    id: row.id, mine: row.senderId === me, text: decryptSecret(row.body), senderName,
    sentAt: row.sentAt.toISOString(), read: row.senderId !== me && read,
  };
}

export function teamGroupHistory(session: SessionContext, groupId: string, before?: number): Promise<TeamHistory | null> {
  const org = session.organizationId;
  return getDb().transaction(async tx => {
    const me = await participant(tx, session, groupId);
    if (!me) return null;
    const rows = await tx.select({ message, senderName: user.name, read: receipt.messageId }).from(message)
      .innerJoin(member, sender(org)).innerJoin(user, eq(user.id, member.userId))
      .leftJoin(receipt, myReceipt(org, me.id))
      .where(scoped(message.organizationId, org, eq(message.groupId, groupId),
        before ? lt(message.id, before) : undefined))
      .orderBy(desc(message.id)).limit(TEAM_PAGE_SIZE + 1);
    return {
      messages: rows.slice(0, TEAM_PAGE_SIZE).reverse()
        .map(row => serialize(row.message, me.id, row.senderName, row.read !== null)),
      more: rows.length > TEAM_PAGE_SIZE,
    };
  });
}

export async function sendTeamGroupMessage(
  session: SessionContext, input: { group: string; text: string; clientId: string },
): Promise<TeamMessage | null> {
  const org = session.organizationId;
  const result = await getDb().transaction(async tx => {
    const me = await participant(tx, session, input.group, true);
    if (!me) return null;
    const people = await tx.select({ id: member.id, userId: member.userId, name: user.name }).from(membership)
      .innerJoin(member, and(active(org), eq(member.id, membership.memberId)))
      .innerJoin(user, eq(user.id, member.userId))
      .where(scoped(membership.organizationId, org, eq(membership.groupId, input.group)))
      .for("share");
    const author = people.find(person => person.id === me.id);
    if (!author) return null;
    const [inserted] = await tx.insert(message).values({
      organizationId: org, groupId: input.group, senderId: me.id,
      body: encryptSecret(input.text), clientId: input.clientId,
    }).onConflictDoNothing().returning();
    if (inserted) return { people, message: serialize(inserted, me.id, author.name) };
    const [existing] = await tx.select().from(message)
      .where(scoped(message.organizationId, org, eq(message.groupId, input.group),
        eq(message.senderId, me.id), eq(message.clientId, input.clientId)));
    if (!existing) return null;
    const previous = serialize(existing, me.id, author.name);
    return previous.text === input.text ? { people: [], message: previous } : null;
  });
  if (!result) return null;
  notify(org, result.people);
  return result.message;
}

export async function readTeamGroupMessages(
  session: SessionContext, input: { group: string; ids: number[] },
): Promise<number | null> {
  const org = session.organizationId;
  const changed = await getDb().transaction(async tx => {
    const me = await participant(tx, session, input.group);
    if (!me) return null;
    const rows = await tx.select({ id: message.id }).from(message)
      .where(scoped(message.organizationId, org, eq(message.groupId, input.group),
        ne(message.senderId, me.id), inArray(message.id, input.ids))).for("share");
    if (!rows.length) return 0;
    const added = await tx.insert(receipt).values(rows.map(row => ({
      organizationId: org, groupId: input.group, memberId: me.id, messageId: row.id,
    }))).onConflictDoNothing().returning({ id: receipt.messageId });
    return added.length;
  });
  if (changed) publishTeamUpdate(org, session.userId);
  return changed;
}
