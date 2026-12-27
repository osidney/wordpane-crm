import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { TEAM_PAGE_SIZE } from "@/lib/team-messages";
import { subscribe, subscribeTeamUpdates } from "@/server/events/bus";
import {
  readTeamMessages, sendTeamMessage, teamHistory, teamPeers, teamUnread, teamWorkspace,
} from "@/server/team/messages";
import {
  createTeamGroup, readTeamGroupMessages, sendTeamGroupMessage, teamGroupHistory,
  teamGroups, teamGroupUnread,
} from "@/server/team/groups";

async function main() {
  assert.equal(new URL(process.env.DATABASE_URL ?? "").pathname, "/wordpane_equipe_qa");
  const sql = getSql(), key = randomUUID(), org = "team-" + key, other = org + "-other";
  const session = (id: string, role = "member", organizationId = org): SessionContext =>
    ({ organizationId, role, userId: key + "-" + id });
  const a = session("ana"), b = session("bruno"), c = session("caio", "owner");
  const d = session("deise", "owner", other), pending = session("eva"), noAccess = session("fabio");
  const g = session("gabi"), h = session("hugo");
  const members = [a, b, c, d, pending, noAccess, g, h];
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
        values(${id(s)},${s.organizationId},${s.userId},${s.role},${[pending, g, h].includes(s)})`;
    }
    await sql`update member set crm_policy='{"modules":{"inbox":"none"}}' where id=${id(noAccess)}`;
    const peers = await teamPeers(a);
    assert.deepEqual(peers?.map(p => p.id), [id(b), id(c)]);
    assert.equal(peers?.[0]?.last, null);
    const initial = await teamWorkspace(a);
    assert.ok(initial);
    assert.equal(initial.me.id, id(a));
    assert.equal(initial.me.name, a.userId);
    assert.deepEqual(initial.peers, peers);
    assert.deepEqual(initial.groups, []);
    assert.deepEqual(initial.unavailable.map(p => p.id), [id(noAccess)]);
    assert.equal(initial.unavailable[0]?.name, noAccess.userId);
    assert.deepEqual(Object.keys(initial.unavailable[0] ?? {}).sort(), ["id", "name", "photo"]);
    assert.equal(await teamWorkspace(pending), null);
    assert.equal(await teamWorkspace(noAccess), null);
    assert.equal(await teamWorkspace({ ...a, organizationId: other }), null);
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

    // Dois convites aceitos depois das conversas privadas. O proprietário fica fora do grupo.
    await sql`update member set team_invitation_pending=false where id in ${sql([id(g), id(h)])}`;
    events.length = 0;
    const expectEvents = (...recipients: SessionContext[]) =>
      assert.deepEqual(events.splice(0).sort(), recipients.map(s => s.userId).sort());
    const groupInput = { name: "Planejamento", memberIds: [id(g), id(h)], clientId: randomUUID() };
    for (const excluded of [a, b, d, pending, noAccess, g]) {
      assert.equal(await createTeamGroup(a, { ...groupInput, memberIds: [id(g), id(excluded)] }), null);
    }
    assert.deepEqual(await teamGroups(a), []);
    expectEvents();

    const created = await createTeamGroup(a, groupInput);
    assert.ok(created);
    const group = created.id;
    expectEvents(a, g, h);
    assert.equal((await createTeamGroup(a, groupInput))?.id, group);
    assert.equal((await createTeamGroup(a, { ...groupInput, memberIds: [id(h), id(g)] }))?.id, group);
    assert.equal(await createTeamGroup(a, { ...groupInput, name: "Alterado" }), null);
    assert.equal(await createTeamGroup(a, { ...groupInput, memberIds: [id(g)] }), null);
    expectEvents();
    const groups = await teamGroups(g);
    assert.equal(groups?.length, 1);
    assert.equal(groups?.[0]?.name, groupInput.name);
    assert.equal(groups?.[0]?.last, null);
    assert.deepEqual(groups?.[0]?.members.map(m => m.id).sort(), [a, g, h].map(id).sort());

    const post = { group, text: "Mensagem somente do grupo", clientId: randomUUID() };
    const sent = await sendTeamGroupMessage(a, post);
    assert.ok(sent?.mine);
    expectEvents(a, g, h);
    assert.equal((await sendTeamGroupMessage(a, post))?.id, sent.id);
    assert.equal(await sendTeamGroupMessage(a, { ...post, text: "Outro conteúdo" }), null);
    const [cipher] = await sql`select body from team_group_message where organization_id=${org} and id=${sent.id}`;
    assert.ok(cipher?.body && !JSON.stringify(cipher.body).includes(post.text));
    const receipt = { group, ids: [sent.id] };
    for (const excluded of [c, d, pending, noAccess]) {
      assert.equal(await teamGroupHistory(excluded, group), null);
      assert.equal(await sendTeamGroupMessage(excluded, { ...post, clientId: randomUUID() }), null);
      assert.equal(await readTeamGroupMessages(excluded, receipt), null);
    }
    assert.deepEqual(await teamGroups(c), []);
    assert.deepEqual(await teamGroups(d), []);
    assert.equal(await teamUnread(c), 0);
    assert.equal(await teamGroupUnread(a), 0);
    assert.equal(await readTeamGroupMessages(a, receipt), 0);
    expectEvents();

    const preview = (await teamGroups(g))?.[0];
    assert.equal(preview?.last?.text, post.text);
    assert.equal(preview?.last?.senderName, a.userId);
    assert.equal(preview?.unread, 1);
    assert.deepEqual((await teamHistory(g, id(a)))?.messages, []);
    const direct = await send(a, g, "Só para Gabi");
    assert.ok(direct);
    expectEvents(a, g);
    assert.equal(await teamGroupUnread(g), 1);
    assert.equal(await teamUnread(g), 2);
    const active = await teamWorkspace(g);
    assert.deepEqual(active?.groups, [preview]);
    assert.deepEqual(active?.peers.map(p => p.id).sort(), [a, c, h].map(id).sort());
    assert.equal(active?.peers.find(p => p.id === id(a))?.last?.text, direct.text);
    assert.deepEqual((await teamWorkspace(c))?.groups, []);
    const otherGroup = await createTeamGroup(a, { ...groupInput, memberIds: [id(g)], clientId: randomUUID() });
    assert.ok(otherGroup && otherGroup.id !== group);
    expectEvents(a, g);
    assert.equal(await readTeamGroupMessages(g, { ...receipt, group: otherGroup.id }), 0);
    assert.deepEqual((await teamGroupHistory(g, otherGroup.id))?.messages, []);
    assert.equal(await readTeamGroupMessages(g, receipt), 1);
    assert.equal(await readTeamGroupMessages(g, receipt), 0);
    expectEvents(g);
    assert.equal(await teamUnread(g), 1);
    assert.equal(await teamGroupUnread(g), 0);
    assert.equal(await teamGroupUnread(h), 1);
    assert.equal((await teamGroupHistory(g, group))?.messages[0]?.read, true);
    assert.equal((await teamGroupHistory(h, group))?.messages[0]?.read, false);
    assert.equal(await readTeamMessages(g, { peer: id(a), ids: [direct.id] }), 1);
    expectEvents(a, g);
    assert.equal(await teamUnread(g), 0);

    // A política salva deve valer imediatamente, mesmo com a sessão antiga.
    await sql`update member set crm_policy='{"modules":{"inbox":"read"}}' where id=${id(h)}`;
    assert.equal(await createTeamGroup(h, { ...groupInput, memberIds: [id(g)] }), null);
    assert.equal(await sendTeamGroupMessage(h, { ...post, clientId: randomUUID() }), null);
    assert.equal(await readTeamGroupMessages(h, receipt), 1);
    expectEvents(h);
    await sql`update member set crm_policy='{"modules":{"inbox":"none"}}' where id=${id(h)}`;
    assert.equal(await teamGroups(h), null);
    assert.equal(await teamGroupHistory(h, group), null);
    assert.equal(await teamGroupUnread(h), null);
    assert.equal(await teamWorkspace(h), null);
    const afterRevocation = await teamWorkspace(a);
    assert.deepEqual(afterRevocation?.peers.map(p => p.id).sort(), [c, g].map(id).sort());
    assert.deepEqual(afterRevocation?.unavailable.map(p => p.id).sort(), [noAccess, h].map(id).sort());
    assert.ok(afterRevocation?.unavailable.every(p => !("last" in p) && !("unread" in p)));
    assert.equal(await sendTeamGroupMessage(h, { ...post, clientId: randomUUID() }), null);
    const answer = await sendTeamGroupMessage(g, { group, text: "Resposta", clientId: randomUUID() });
    assert.ok(answer);
    expectEvents(a, g);
    assert.equal(await readTeamGroupMessages(h, { group, ids: [answer.id] }), null);
    assert.deepEqual((await teamGroupHistory(a, group, answer.id))?.messages.map(m => m.id), [sent.id]);
    assert.equal(await teamUnread(a), 1);
    assert.equal(await teamUnread(g), 0);
    expectEvents();

    const [rows] = await sql`select (select count(*) from conversation where organization_id=${org}) +
      (select count(*) from contact where organization_id=${org}) +
      (select count(*) from lead where organization_id=${org}) +
      (select count(*) from message where organization_id=${org}) as total`;
    assert.equal(Number(rows?.total), 0);
    console.log("Conversas e grupos validados com dois CRMs, permissões, isolamento, leitura, paginação, eventos e remoção.");
  } finally {
    stop.forEach(unsubscribe => unsubscribe());
    await sql`delete from organization where id in (${org}, ${other})`;
    await sql`delete from "user" where id in ${sql(members.map(s => s.userId))}`;
    await sql.end();
  }
}

void main();
