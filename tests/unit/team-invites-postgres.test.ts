import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { verifyPassword } from "better-auth/crypto";
import { getSql } from "@/lib/db";
import {
  acceptInvitation, issueInvitation, listInvitations, previewInvitation, revokeInvitation,
} from "@/server/team-invites/service";

const url = new URL(process.env.DATABASE_URL || "postgres://localhost/unused");
const enabled = process.env.CRM_TEAM_INVITES_POSTGRES_TEST === "1" &&
  ["localhost", "127.0.0.1"].includes(url.hostname) && /^\/qa_invites_\w+$/.test(url.pathname);

describe.runIf(enabled)("convite pessoal de equipe no PostgreSQL", () => {
  const owner = { userId: randomUUID(), role: "owner", organizationId: randomUUID() };
  const other = { ...owner, userId: randomUUID(), organizationId: randomUUID() };
  const member = randomUUID();
  const email = () => randomUUID() + "@example.org";
  const registered = email();
  const password = randomUUID();
  const invite = async (address = email()) => {
    const { url, expiresAt } = await issueInvitation(owner, { name: "Convidado", email: address });
    const { id } = (await listInvitations(owner)).find(i => i.email === address)!;
    return { id, token: new URL(url).hash.slice(1), name: "Convidado", email: address, password, expiresAt };
  };

  beforeAll(async () => {
    const sql = getSql();
    for (const ctx of [owner, other]) {
      await sql`insert into organization (id, name, slug) values (${ctx.organizationId},'Equipe',${ctx.organizationId})`;
      await sql`insert into "user" (id, name, email)
        values (${ctx.userId}, 'Proprietário', ${ctx === owner ? registered : email()})`;
      await sql`insert into member (id, organization_id, user_id, role)
        values (${ctx === owner ? member : randomUUID()}, ${ctx.organizationId}, ${ctx.userId}, 'owner')`;
    }
  });
  afterAll(async () => {
    const sql = getSql();
    for (const ctx of [owner, other]) {
      await sql`delete from "user" where id in (select user_id from member where organization_id=${ctx.organizationId})`;
      await sql`delete from organization where id=${ctx.organizationId}`;
    }
  });

  it("exibe apenas dados de apresentação e armazena só o digest do link por 48 horas", async () => {
    const link = await invite();
    const [row] = await getSql()`select token_hash, expires_at = created_at + interval '48 hours' as valid
      from team_invite_link where id=${link.id}`;
    expect(row!.valid).toBe(true);
    expect(row!.token_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(link.token).toMatch(/^[a-zA-Z0-9_-]{43}$/);
    expect(await previewInvitation(link.token)).toEqual({
      name: link.name, email: link.email, organizationName: "Equipe", expiresAt: link.expiresAt,
    });
    expect(Object.keys((await listInvitations(owner))[0]!).sort()).toEqual(["createdAt", "email", "expiresAt", "id", "name"]);
  });

  it("exige proprietário e separa convites por empresa, inclusive reemissão e cancelamento", async () => {
    const link = await invite();
    await expect(listInvitations(other)).resolves.toEqual([]);
    await expect(issueInvitation({ ...owner, role: "admin" }, { id: link.id })).rejects.toMatchObject({ status: 403 });
    await expect(revokeInvitation({ ...owner, role: "member" }, link.id)).rejects.toMatchObject({ status: 403 });
    await expect(issueInvitation(other, { id: link.id })).rejects.toMatchObject({ status: 410 });
    await expect(revokeInvitation(other, link.id)).rejects.toMatchObject({ status: 410 });
    const reissued = await issueInvitation(owner, { id: link.id });
    const token = new URL(reissued.url).hash.slice(1);
    await expect(previewInvitation(link.token)).rejects.toMatchObject({ status: 410 });
    await expect(previewInvitation(token)).resolves.toMatchObject({ email: link.email });
    await revokeInvitation(owner, link.id);
    await expect(acceptInvitation({ ...link, token })).rejects.toMatchObject({ status: 410 });
  });

  it("recusa e-mails cadastrados ou reservados e mantém o convite após o conflito", async () => {
    const link = await invite();
    const reserved = await invite();
    for (const email of [registered, reserved.email]) {
      await expect(invite(email)).rejects.toMatchObject({ status: 409 });
      await expect(acceptInvitation({ ...link, email })).rejects.toMatchObject({ status: 409 });
      await expect(previewInvitation(link.token)).resolves.toMatchObject({ email: link.email });
    }
  });

  it("não autoriza uma conta alternativa após cadastro do e-mail original", async () => {
    const link = await invite();
    const id = randomUUID();
    await getSql()`insert into "user" (id, name, email) values (${id}, 'Teste', ${link.email})`;
    try {
      await expect(previewInvitation(link.token)).rejects.toMatchObject({ status: 410 });
      await expect(acceptInvitation({ ...link, email: email() })).rejects.toMatchObject({ status: 410 });
      expect((await listInvitations(owner)).some(i => i.id === link.id)).toBe(false);
    } finally {
      await getSql()`delete from "user" where id=${id}`;
    }
  });

  it("um único aceite simultâneo cria um membro com dados editados sem marcar e-mail verificado", async () => {
    const link = await invite();
    const payload = { ...link, name: "Nome corrigido", email: email() };
    const results = await Promise.allSettled([acceptInvitation(payload), acceptInvitation(payload)]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find(r => r.status === "rejected")).toMatchObject({ reason: { status: 410 } });
    const rows = await getSql()`select u.name, u.email_verified, m.role, m.organization_id, m.team_invitation_pending,
      a.password, a.account_id = u.id as valid, a.provider_id from "user" u
      join account a on a.user_id = u.id join member m on m.user_id = u.id where u.email=${payload.email}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: payload.name, email_verified: false, role: "member",
      organization_id: owner.organizationId, team_invitation_pending: false, valid: true, provider_id: "credential" });
    expect(await verifyPassword({ password, hash: rows[0]!.password })).toBe(true);
    await expect(previewInvitation(link.token)).rejects.toMatchObject({ status: 410 });
  });

  it("invalida links expirados e revoga os convites quando o emissor deixa de ser proprietário", async () => {
    const link = await invite();
    const sql = getSql();
    await sql`update team_invite_link set expires_at=now()-interval '1 minute' where id=${link.id}`;
    await expect(acceptInvitation(link)).rejects.toMatchObject({ status: 410 });
    const newer = await invite(link.email);
    await sql`update member set role='admin' where id=${member}`;
    await expect(issueInvitation(owner, { name: "Teste", email: email() })).rejects.toMatchObject({ status: 403 });
    await sql`update member set role='owner' where id=${member}`;
    await expect(acceptInvitation(newer)).rejects.toMatchObject({ status: 410 });
  });
});
