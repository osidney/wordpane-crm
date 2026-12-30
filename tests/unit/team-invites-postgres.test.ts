import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { getAuth } from "@/lib/auth";
import type { ProfileAssignment } from "@/lib/auth/access-profiles";
import { getSql } from "@/lib/db";
import { resolveMembership } from "@/server/auth/on-signup";
import { invitationDelivery } from "@/server/mail/team-links";
import * as smtp from "@/server/mail/smtp";
import { saveProfile } from "@/server/team/access-profiles";
import {
  acceptInvitation, createTeamAccount, issueInvitation, listInvitations, previewInvitation, revokeInvitation,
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
  const support: ProfileAssignment = { profileId: "support", profileVersion: 1, groups: [], connections: [] };
  const admin: ProfileAssignment = { ...support, profileId: "admin", confirmAdmin: true };
  const invite = async (address = email(), assignment?: ProfileAssignment) => {
    const { url, expiresAt } = await issueInvitation(owner, { name: "Convidado", email: address, assignment });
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
    const actions = await getSql()`select action from crm_settings_activity where organization_id=${owner.organizationId}
      and actor=${owner.userId} and access_event and action like ${"%#" + link.id.slice(0, 8) + "%"} order by id`;
    expect(actions.map(a => a.action.split(" ")[0])).toEqual(["Criou", "Reemitiu", "Revogou"]);
    for (const value of [link.email, link.token, token]) expect(JSON.stringify(actions)).not.toContain(value);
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

  it("reemitir mantém o perfil, o grupo e a conexão escolhidos pelo proprietário, sem expor esses dados na prévia", async () => {
    const sql = getSql(), org = owner.organizationId, group = randomUUID(), key = "whatsapp:principal";
    await sql`insert into crm_team_group(id, organization_id, name) values (${group},${org},'Suporte')`;
    await sql`insert into crm_connection_access(organization_id, connection_key) values (${org},${key})`;
    try {
      const assignment = { ...support, groups: [group], connections: [key] };
      const link = await invite(email(), assignment);
      expect((await listInvitations(owner)).find(i => i.id === link.id)?.assignment).toEqual(assignment);
      const renewed = await issueInvitation(owner, { id: link.id });
      const token = new URL(renewed.url).hash.slice(1);
      expect(await previewInvitation(token)).not.toHaveProperty("assignment");
      const edited = email();
      await acceptInvitation({ ...link, email: edited, token });
      const [row] = await sql`select m.role, m.crm_profile_id, m.crm_policy, m.crm_groups,
        exists(select 1 from crm_connection_user g where g.organization_id=m.organization_id
          and g.member_id=m.id and g.connection_key=${key}) as connected
        from member m join "user" u on u.id=m.user_id where u.email=${edited} and m.organization_id=${org}`;
      expect(row).toMatchObject({ role: "member", crm_profile_id: "support", crm_policy: {
        scope: "team", modules: { pipeline: "read", inbox: "operate" },
      }, crm_groups: [group], connected: true });
    } finally {
      await sql`delete from crm_connection_access where organization_id=${org} and connection_key=${key}`;
    }
  });

  it("protege os vínculos e os convites que ficariam sem acesso na edição coletiva", async () => {
    const sql = getSql(), org = owner.organizationId, key = "whatsapp:restrito";
    const profile = await saveProfile(owner, { op: "create", name: "Relatórios", description: "",
      policy: { scope: "all", triage: true, actions: [], modules: { contacts: "read", results: "read" } } });
    await sql`insert into crm_connection_access(organization_id, connection_key) values (${org},${key})`;
    try {
      const assignment = { ...support, profileId: profile.id };
      const link = await invite(email(), assignment);
      const edit = { op: "edit" as const, id: profile.id, version: 1, name: profile.name, description: "",
        policy: { ...profile.policy, modules: { results: "read" as const } } };
      await expect(saveProfile(owner, { ...edit, memberIds: [], inviteIds: [link.id] }))
        .rejects.toMatchObject({ status: 422 });
      await acceptInvitation(link);
      const [person] = await sql`select id from member where organization_id=${org} and crm_profile_id=${profile.id}`;
      await expect(saveProfile(owner, { ...edit, memberIds: [person!.id], inviteIds: [] }))
        .rejects.toMatchObject({ status: 422 });
      await sql`insert into crm_connection_user(organization_id,connection_key,member_id) values (${org},${key},${person!.id})`;
      await expect(saveProfile(owner, { ...edit, memberIds: [person!.id], inviteIds: [] }))
        .resolves.toMatchObject({ version: 2 });
    } finally {
      await sql`delete from crm_connection_access where organization_id=${org} and connection_key=${key}`;
    }
  });

  it("uma seleção indisponível mantém o link e não deixa usuários órfãos", async () => {
    const sql = getSql(), org = owner.organizationId, group = randomUUID();
    await sql`insert into crm_team_group(id, organization_id, name) values (${group},${org},'Plantão')`;
    const assignment = { ...support, groups: [group] };
    const link = await invite(email(), assignment);
    await sql`delete from crm_team_group where id=${group} and organization_id=${org}`;
    await expect(issueInvitation(owner, { id: link.id })).rejects.toThrow();
    await expect(acceptInvitation(link)).rejects.toThrow();
    await expect(previewInvitation(link.token)).resolves.toMatchObject({ email: link.email });
    expect(await sql`select id from "user" where email=${link.email}`).toHaveLength(0);
    await revokeInvitation(owner, link.id);
  });

  it("aplica a última versão do perfil compartilhado e inclui o membro no departamento quando aceita", async () => {
    const sql = getSql(), org = owner.organizationId;
    const department = { id: randomUUID(), name: "Retenção", type: "Texto", entity: "Contatos",
      options: "", members: [], active: true };
    await sql`insert into crm_preference(organization_id, section, value)
      values(${org}, 'departments', ${sql.json([department])})`;
    const first = await saveProfile(owner, { op: "create", name: "Suporte N2", description: "",
      policy: { scope: "team", triage: true, actions: [], modules: { contacts: "read" } } });
    const assignment = { ...support, departments: [department.id], profileId: first.id };
    await expect(issueInvitation(other, { email: email(), name: "Externo",
      assignment: { ...support, profileId: first.id } })).rejects.toMatchObject({ status: 404 });
    const link = await invite(email(), assignment);
    await saveProfile(owner, { op: "edit", name: first.name, id: first.id, version: first.version,
      description: "", memberIds: [], inviteIds: [link.id],
      policy: { ...first.policy, modules: { contacts: "operate" } } });
    expect((await listInvitations(owner)).find(i => i.id === link.id)?.assignment?.profileVersion).toBe(2);
    await acceptInvitation(link);
    const [row] = await sql`select m.id, m.crm_profile_id, m.crm_policy, p.value from member m
      join "user" u on u.id=m.user_id
      join crm_preference p on p.organization_id=m.organization_id and p.section='departments' and p.subject=''
      where m.organization_id=${org} and u.email=${link.email}`;
    expect(row).toMatchObject({ crm_profile_id: first.id, crm_policy: { modules: { contacts: "operate" } },
      value: [{ id: department.id, members: [row!.id] }] });
  });

  it("impede acesso administrativo por link, senha manual ou e-mail sem confirmação explícita", async () => {
    const data = { email: email(), name: "Admin", assignment: admin };
    await expect(issueInvitation(owner, data)).rejects.toThrow();
    await expect(createTeamAccount(owner, { ...data, password })).rejects.toThrow();
    await expect(createTeamAccount(owner, { ...data, assignment: { ...admin, confirmAdmin: false } })).rejects.toThrow();
    expect(await getSql()`select id from "user" where email=${data.email}`).toHaveLength(0);
    expect((await listInvitations(owner)).some(i => i.email === data.email)).toBe(false);
  });

  it("cadastro manual usa a senha do Better Auth sem sessão lateral e rejeita grupo de outra empresa", async () => {
    const sql = getSql(), group = randomUUID();
    const data = { email: email(), name: "Operador", password };
    await sql`insert into crm_team_group(id, organization_id, name) values (${group},${other.organizationId},'Outra empresa')`;
    await expect(createTeamAccount(owner, { ...data, assignment: { ...support, groups: [group] } })).rejects.toThrow();
    expect(await sql`select id from "user" where email=${data.email}`).toHaveLength(0);
    const userId = await createTeamAccount(owner, { ...data, assignment: support });
    expect(await sql`select id from session where user_id=${userId}`).toHaveLength(0);
    const [row] = await sql`select role, crm_profile_id, crm_policy from member
      where organization_id=${owner.organizationId} and user_id=${userId}`;
    expect(row).toMatchObject({ role: "member", crm_profile_id: "support", crm_policy: { scope: "team" } });
    const result = await getAuth().api.signInEmail({ body: { email: data.email, password } });
    expect(result.user.id).toBe(userId);
  });

  it("o administrador convidado por SMTP só ganha sessão ativa depois de definir a senha pelo e-mail", async () => {
    const data = { email: email(), name: "Administradora", assignment: admin };
    const userId = await createTeamAccount(owner, data);
    await expect(resolveMembership(userId)).resolves.toBeNull();
    await expect(resolveMembership(userId, { includePending: true })).resolves.toMatchObject({ organizationId: owner.organizationId });
    const send = vi.spyOn(smtp, "sendAccountEmail").mockResolvedValue(true);
    try {
      const delivery = { org: owner.organizationId, userId, delivered: false };
      const auth = getAuth();
      await invitationDelivery.run(delivery, () => auth.api.requestPasswordReset({ body: { email: data.email } }));
      expect(delivery.delivered).toBe(true);
      const token = new URL(send.mock.calls[0]![0].url).searchParams.get("token")!;
      await auth.api.resetPassword({ body: { token, newPassword: password } });
      await expect(resolveMembership(userId)).resolves.toEqual({ organizationId: owner.organizationId, role: "admin" });
      const login = await auth.api.signInEmail({ body: { email: data.email, password } });
      expect(login.user.id).toBe(userId);
    } finally {
      send.mockRestore();
    }
  });

  it("protege o proprietário e exige as rotas de equipe do CRM, sem impedir a seleção da empresa", async () => {
    const { organizationId, userId } = owner;
    await getSql()`insert into account(id, account_id, provider_id, user_id, password)
      values (${randomUUID()}, ${userId}, 'credential', ${userId}, ${await hashPassword(password)})`;
    const auth = getAuth();
    const login = await auth.api.signInEmail({ body: { email: registered, password }, asResponse: true });
    expect(login.status).toBe(200);
    const cookie = login.headers.getSetCookie().map(v => v.split(";")[0]).join("; ");
    const origin = new URL(process.env.APP_BASE_URL!).origin;
    const post = (action: string, body: object) => auth.handler(new Request(`${origin}/api/auth/organization/${action}`, {
      method: "POST", headers: { origin, cookie, "content-type": "application/json" }, body: JSON.stringify(body),
    }));
    for (const [action, body] of Object.entries({
      "invite-member": { email: email(), role: "admin", organizationId },
      "accept-invitation": { invitationId: randomUUID() },
      "update-member-role": { memberId: member, role: "member", organizationId },
      "remove-member": { memberIdOrEmail: member, organizationId },
      leave: { organizationId },
      create: { name: "Outra empresa", slug: randomUUID() },
      delete: { organizationId },
    })) {
      const response = await post(action, body);
      expect(response.status, action).toBe(403);
      expect(await response.json()).toMatchObject({ message: expect.stringContaining("configurações de equipe") });
    }
    expect((await post("set-active", { organizationId })).status).toBe(200);
    await expect(resolveMembership(userId)).resolves.toEqual({ organizationId, role: "owner" });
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
