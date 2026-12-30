import { createHash, randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import type { TransactionSql } from "postgres";
import { profileAssignmentSchema, type ProfileAssignment } from "@/lib/auth/access-profiles";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { getEnv } from "@/lib/env";
import { assignProfile, auditProfile, validateAssignment } from "@/server/team/access-profiles";

type Identity = { name: string; email: string };
type Enrollment = Identity & { assignment?: ProfileAssignment };
type Invitation = Identity & { id: string; createdAt: Date; expiresAt: Date };

export class InvitationError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const invalidLink = () => new InvitationError(410, "invalid_invitation",
  "Este convite não está mais disponível. Solicite um novo link ao proprietário do CRM.");
const unavailable = () => new InvitationError(409, "email_unavailable",
  "Este e-mail já está em uso ou tem um convite pendente. Confira os dados ou fale com o proprietário do CRM.");
const forbidden = () => new InvitationError(403, "forbidden",
  "Apenas o proprietário pode gerenciar convites.");
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

// Convites anteriores à criação dos perfis têm assignment nulo. Configurações
// presentes mas inválidas jamais devem criar um membro com acesso genérico.
function storedAssignment(value: unknown) {
  if (value === null) return undefined;
  const parsed = profileAssignmentSchema.safeParse(value);
  if (!parsed.success) throw invalidLink();
  return parsed.data;
}

export async function listInvitations(session: SessionContext): Promise<(Invitation & { assignment?: ProfileAssignment })[]> {
  if (session.role !== "owner") throw forbidden();
  const rows = await getSql()<(Invitation & { assignment: ProfileAssignment | null })[]>`
    select i.id, i.name, i.email, i.created_at as "createdAt", i.expires_at as "expiresAt", i.crm_assignment as assignment
    from team_invite_link i
    join member m on m.id = i.inviter_id and m.organization_id = i.organization_id and m.role = 'owner'
    where i.organization_id = ${session.organizationId} and i.expires_at > now()
      and not exists (select 1 from "user" u where lower(u.email) = i.email)
    order by i.created_at desc, i.id`;
  return rows.map(({ assignment, ...invite }) => assignment === null ? invite : { ...invite, assignment });
}

// Serializa reservas de e-mail e trocas de endereço entre convites da mesma empresa.
async function lockOrganization(tx: TransactionSql, org: string) {
  await tx`select id from organization where id = ${org} for no key update`;
}

async function ownerMember(tx: TransactionSql, session: SessionContext) {
  if (session.role !== "owner") throw forbidden();
  await lockOrganization(tx, session.organizationId);
  const [owner] = await tx<{ id: string }[]>`
    select id from member where organization_id = ${session.organizationId}
    and user_id = ${session.userId} and role = 'owner' and not team_invitation_pending for share`;
  if (!owner) throw forbidden();
  return owner.id;
}

async function assertAvailable(tx: TransactionSql, org: string, email: string, exceptId: string | null) {
  const [taken] = await tx`
    select 1 from "user" where lower(email) = ${email}
    union all
    select 1 from team_invite_link where organization_id = ${org}
    and email = ${email} and id is distinct from ${exceptId}::uuid and expires_at > now()
    limit 1`;
  if (taken) throw unavailable();
}

// A credencial do Better Auth, o membro, o papel e a política só passam a
// existir juntos. Não criamos uma sessão no navegador do proprietário.
async function insertAccount(
  tx: TransactionSql, org: string, actorUserId: string, person: Enrollment,
  passwordHash: string, method: "manual" | "email" | "accept",
) {
  const userId = randomUUID(), memberId = newId("member");
  const [user] = await tx`insert into "user" (id, name, email, email_verified)
    values (${userId}, ${person.name}, ${person.email}, false) on conflict (email) do nothing returning id`;
  if (!user) throw unavailable();
  await tx`insert into account (id, account_id, provider_id, user_id, password)
    values (${randomUUID()}, ${userId}, 'credential', ${userId}, ${passwordHash})`;
  await tx`insert into member (id, organization_id, user_id, role, team_invitation_pending)
    values (${memberId}, ${org}, ${userId}, 'member', ${method === "email"})`;
  if (person.assignment) await assignProfile(tx, org, actorUserId, memberId, person.assignment, method);
  return userId;
}

export async function createTeamAccount(session: SessionContext, input: Enrollment & { password?: string }) {
  if (session.role !== "owner") throw forbidden();
  const method = input.password === undefined ? "email" : "manual";
  const hash = await hashPassword(input.password ?? randomBytes(36).toString("base64url"));
  const org = session.organizationId;
  return getSql().begin(async tx => {
    await ownerMember(tx, session);
    await assertAvailable(tx, org, input.email, null);
    return insertAccount(tx, org, session.userId, input, hash, method);
  });
}

export async function issueInvitation(session: SessionContext, input: Enrollment | { id: string }) {
  const token = randomBytes(32).toString("base64url");
  const hash = digest(token);
  const url = new URL("/convite", getEnv().APP_BASE_URL);
  url.hash = token;
  const org = session.organizationId;
  const expiresAt = await getSql().begin(async tx => {
    const inviter = await ownerMember(tx, session);
    await tx`delete from team_invite_link where organization_id = ${org} and expires_at <= now()`;
    if ("id" in input) {
      const [link] = await tx`select email, crm_assignment from team_invite_link
        where organization_id = ${org} and id = ${input.id} for update`;
      if (!link) throw invalidLink();
      await assertAvailable(tx, org, link.email, input.id);
      const assignment = storedAssignment(link.crm_assignment);
      const profile = assignment && await validateAssignment(tx, org, assignment, "link");
      const [updated] = await tx<{ expiresAt: Date }[]>`update team_invite_link
        set token_hash = ${hash}, inviter_id = ${inviter}, created_at = now(), expires_at = now() + interval '48 hours'
        where organization_id = ${org} and id = ${input.id} returning expires_at as "expiresAt"`;
      await auditProfile(tx, org, session.userId,
        `Reemitiu o convite #${input.id.slice(0, 8)} · ${profile?.name ?? "Membro"}`);
      return updated!.expiresAt;
    }
    await assertAvailable(tx, org, input.email, null);
    const profile = input.assignment && await validateAssignment(tx, org, input.assignment, "link");
    const [created] = await tx<{ id: string; expiresAt: Date }[]>`insert into team_invite_link
      (organization_id, inviter_id, name, email, token_hash, expires_at, crm_assignment)
      values (${org}, ${inviter}, ${input.name}, ${input.email}, ${hash}, now() + interval '48 hours',
        ${input.assignment ? JSON.stringify(input.assignment) : null}::text::jsonb)
      returning id, expires_at as "expiresAt"`;
    await auditProfile(tx, org, session.userId,
      `Criou o convite #${created!.id.slice(0, 8)} · ${profile?.name ?? "Membro"}`);
    return created!.expiresAt;
  });
  return { url: url.href, expiresAt };
}

export async function revokeInvitation(session: SessionContext, id: string) {
  await getSql().begin(async tx => {
    await ownerMember(tx, session);
    const [removed] = await tx`delete from team_invite_link where organization_id = ${session.organizationId}
      and id = ${id} returning id`;
    if (!removed) throw invalidLink();
    await auditProfile(tx, session.organizationId, session.userId, `Revogou o convite #${id.slice(0, 8)}`);
  });
}

async function findLink(hash: string) {
  const [link] = await getSql()<(Identity & { organizationId: string; organizationName: string; expiresAt: Date })[]>`
    select i.name, i.email, o.id as "organizationId", o.name as "organizationName", i.expires_at as "expiresAt"
    from team_invite_link i
    join member m on m.id = i.inviter_id and m.organization_id = i.organization_id and m.role = 'owner'
    join organization o on o.id = i.organization_id
    where i.token_hash = ${hash} and i.expires_at > now()
      and not exists (select 1 from "user" u where lower(u.email) = i.email)`;
  if (!link) throw invalidLink();
  return link;
}

export async function previewInvitation(token: string) {
  const { name, email, organizationName, expiresAt } = await findLink(digest(token));
  return { name, email, organizationName, expiresAt };
}

export async function acceptInvitation(input: Identity & { password: string; token: string }) {
  const hash = digest(input.token);
  // Não calcula o hash caro da senha para links inválidos, nem segura locks durante o cálculo.
  const { organizationId: org } = await findLink(hash);
  const password = await hashPassword(input.password);
  await getSql().begin(async tx => {
    await lockOrganization(tx, org);
    // Excluir e criar na mesma transação garante uso único e preserva o link em caso de erro.
    const [link] = await tx`delete from team_invite_link i
      using (select id, user_id from member where organization_id = ${org}
        and role = 'owner' and not team_invitation_pending for share) inviter
      where i.token_hash = ${hash} and i.organization_id = ${org} and i.expires_at > clock_timestamp()
        and i.inviter_id = inviter.id
      returning i.email, i.crm_assignment, inviter.user_id`;
    if (!link) throw invalidLink();
    await assertAvailable(tx, org, input.email, null);
    if (input.email !== link.email) await assertAvailable(tx, org, link.email, null);
    // O destinatário só pode editar a identidade. O acesso vem do vínculo salvo.
    await insertAccount(tx, org, link.user_id, {
      name: input.name, email: input.email, assignment: storedAssignment(link.crm_assignment),
    }, password, "accept");
  });
}
