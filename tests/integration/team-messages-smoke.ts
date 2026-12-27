import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { TEAM_PAGE_SIZE } from "@/lib/team-messages";
import { subscribe, subscribeTeamUpdates } from "@/server/events/bus";
import {
  readTeamMessages, sendTeamMessage, teamHistory, teamPeers, teamUnread,
} from "@/server/team/messages";

async function main() {
  assert.equal(new URL(process.env.DATABASE_URL ?? "").pathname, "/wordpane_equipe_qa");
  const sql = getSql(), key = randomUUID(), org = "team-" + key, other = org + "-other";
  const session = (id: string, role = "member", organizationId = org): SessionContext =>
    ({ organizationId, role, userId: key + "-" + id });
  const a = session("ana"), b = session("bruno"), c = session("caio", "owner");
  const d = session("deise", "owner", other), pending = session("eva"), noAccess = session("fabio");
  const members = [a, b, c, d, pending, noAccess];
  const id = (s: SessionContext) => "mem-" + s.userId;
  const send = (actor: SessionContext, peer: SessionContext, text = "Mensagem privada", clientId = randomUUID()) =>
    sendTeamMessage(actor, { peer: id(peer), text, clientId });
  const events: string[] = [];
  const stop = [
    subscribe(org, () => events.push("shared")),
    ...members.map(s => subscribeTeamUpdates(s.organizationId, s.userId, () => events.push(s.userId))),
  ];
  try {
    await sql`insert into organization(id,name) values(${org},'Empresa A'),(${other},'Empresa B')`;
    for (const s of members) {
      await sql`insert into "user"(id,name,email) values(${s.userId},${s.userId},${s.userId + "@example.test"})`;
      await sql`insert into member(id, organization_id, user_id, role, team_invitation_pending)
        values(${id(s)},${s.organizationId},${s.userId},${s.role},${s === pending})`;
    }
    await sql`update member set crm_policy='{"modules":{"inbox":"none"}}' where id=${id(noAccess)}`;
    const peers = await teamPeers(a);
    assert.deepEqual(peers?.map(p => p.id), [id(b), id(c)]);
    assert.equal(peers?.[0]?.last, null);
    for (const excluded of [a, d, pending, noAccess]) {
      assert.equal(await send(a, excluded), null);
      assert.equal(await teamHistory(a, id(excluded)), null);
    }
    assert.equal(await teamPeers(pending), null);
    assert.equal(await teamPeers(noAccess), null);
    assert.equal(await send(d, a), null);
    assert.equal(await send({ ...a, organizationId: other }, d), null);

    const keyA = randomUUID();
    const first = await send(a, b, "Mensagem privada", keyA);
    assert.ok(first && first.mine && !first.read);
    assert.equal((await send(a, b, "Mensagem privada", keyA))?.id, first.id);
    assert.equal(await send(a, b, "Texto diferente", keyA), null);
    assert.deepEqual(events, [a.userId, b.userId]);
    const [stored] = await sql`select body from team_message where id=${first.id}`;
    assert.ok(stored && !JSON.stringify(stored.body).includes("Mensagem privada"));
    assert.equal(await teamUnread(a), 0);
    assert.equal(await teamUnread(b), 1);
    assert.equal((await teamPeers(b))?.[0]?.last?.text, first.text);
    assert.equal((await teamPeers(b))?.[0]?.unread, 1);
    assert.equal((await teamHistory(b, id(a)))?.messages[0]?.mine, false);
    // Até o proprietário só acessa os próprios pares.
    assert.equal((await teamHistory(c, id(a)))?.messages.length, 0);
    assert.equal((await teamHistory(c, id(b)))?.messages.length, 0);
    assert.ok((await teamPeers(c))?.every(p => p.last === null && p.unread === 0));
    assert.equal(await readTeamMessages(c, { peer: id(a), ids: [first.id] }), 0);
    assert.equal(await readTeamMessages(a, { peer: id(b), ids: [first.id] }), 0);
    assert.equal(await readTeamMessages(b, { peer: id(c), ids: [first.id] }), 0);
    assert.equal(await teamUnread(b), 1);
    const second = await send(a, b, "Só depois da consulta");
    assert.ok(second);
    assert.equal(await readTeamMessages(b, { peer: id(a), ids: [first.id] }), 1);
    assert.equal(await readTeamMessages(b, { peer: id(a), ids: [first.id] }), 0);
    assert.equal(await teamUnread(b), 1);
    assert.equal((await teamHistory(a, id(b)))?.messages[0]?.read, true);

    await sql`update member set crm_policy='{"modules":{"inbox":"read"}}' where id=${id(b)}`;
    assert.equal(await send(b, a), null);
    assert.equal(await readTeamMessages(b, { peer: id(a), ids: [second.id] }), 1);
    assert.equal(await teamUnread(b), 0);
    await sql`update member set crm_policy=null where id=${id(b)}`;
    for (let index = 0; index < TEAM_PAGE_SIZE; index++) assert.ok(await send(b, a, "Resposta " + index));
    const recent = await teamHistory(a, id(b));
    assert.equal(recent?.more, true);
    assert.equal(recent?.messages.length, TEAM_PAGE_SIZE);
    const older = await teamHistory(a, id(b), recent?.messages[0]?.id);
    assert.equal(older?.more, false);
    assert.deepEqual(older?.messages.map(m => m.id), [first.id, second.id]);
    assert.equal(await teamUnread(a), TEAM_PAGE_SIZE);
    await sql`delete from member where id=${id(b)}`;
    assert.equal(await teamHistory(a, id(b)), null);
    assert.equal(await teamHistory(b, id(a)), null);
    assert.equal(await send(a, b), null);
    assert.equal(await teamUnread(a), 0);
    assert.equal((await teamPeers(a))?.some(row => row.id === id(b)), false);
    assert.ok(events.every(user => user === a.userId || user === b.userId));
    const [rows] = await sql`select (select count(*) from conversation where organization_id=${org}) +
      (select count(*) from contact where organization_id=${org}) +
      (select count(*) from lead where organization_id=${org}) +
      (select count(*) from message where organization_id=${org}) as total`;
    assert.equal(Number(rows?.total), 0);
    console.log("Equipe validada com dois CRMs, permissões, isolamento, leitura, paginação, eventos e remoção.");
  } finally {
    stop.forEach(unsubscribe => unsubscribe());
    await sql`delete from organization where id in (${org}, ${other})`;
    await sql`delete from "user" where id in ${sql(members.map(s => s.userId))}`;
    await sql.end();
  }
}

void main();
