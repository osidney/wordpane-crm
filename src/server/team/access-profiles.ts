import type { TransactionSql } from "postgres";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { directorySchema } from "@/lib/settings-center";
import { accessSchema, type CrmPolicy } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import {
  builtinProfiles, effectiveProfilePolicy, sanitizeProfilePolicy,
  type AccessProfile, type ProfileAssignment,
} from "@/lib/auth/access-profiles";

export class ProfileError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); }
}
const conflict = () => new ProfileError(409, "stale", "Os acessos mudaram. Atualize a equipe e revise as permissões novamente.");
const denied = () => new ProfileError(403, "permission", "Somente o proprietário pode gerenciar perfis de outras pessoas.");
const missing = () => new ProfileError(404, "profile", "Perfil indisponível para esta empresa.");
const invalid = (message: string) => new ProfileError(422, "invalid_profile", message);
const unique = (values: string[]) => [...new Set(values)];
type Enrollment = "email" | "manual" | "link" | "accept" | "change";

export async function auditProfile(tx: TransactionSql, org: string, actor: string, action: string) {
  await tx`insert into crm_settings_activity(organization_id,actor,action,access_event)
    values(${org},${actor},${action},true)`;
}

async function lockOwner(tx: TransactionSql, s: SessionContext) {
  if (s.role !== "owner") throw denied();
  // Mesmo bloqueio de emissão e aceite de convites, inclusive ao revisar o impacto.
  await tx`select id from organization where id=${s.organizationId} for no key update`;
  const [owner] = await tx`select id from member where organization_id=${s.organizationId}
      and user_id=${s.userId} and role='owner' and not team_invitation_pending for share`;
  if (!owner) throw denied();
}

async function departments(tx: TransactionSql, org: string, lock: boolean) {
  const [pref] = await tx`select value,revision from crm_preference where organization_id=${org}
    and section='departments' and subject='' ${lock ? tx`for update` : tx``}`;
  return { entries: directorySchema.parse(pref?.value ?? []), revision: Number(pref?.revision ?? 0) };
}

async function applyDepartments(tx: TransactionSql, org: string, memberId: string | null, input: ProfileAssignment, method: Enrollment) {
  if (input.departments === undefined) return;
  const { entries, revision } = await departments(tx, org, !!memberId);
  if (method === "change" && revision !== input.departmentRevision) throw conflict();
  const selected = new Set(input.departments);
  if (entries.filter(d => d.active && selected.has(d.id)).length !== selected.size)
    throw invalid("Escolha departamentos ativos desta empresa.");
  if (!memberId) return;
  let changed = false;
  for (const d of entries) {
    if (!d.active || selected.has(d.id) === d.members.includes(memberId)) continue;
    changed = true;
    if (selected.has(d.id)) {
      if (d.members.length >= 500) throw invalid("O departamento já atingiu o limite de integrantes.");
      d.members.push(memberId);
    } else d.members = d.members.filter(id => id !== memberId);
  }
  if (changed) await tx`update crm_preference set value=${JSON.stringify(entries)}::text::jsonb,
    updated_at=now(),revision=revision+1 where organization_id=${org} and section='departments' and subject=''`;
}

async function resolveProfile(tx: TransactionSql, org: string, id: string): Promise<AccessProfile> {
  const template = builtinProfiles.find(p => p.id === id);
  if (template) return template;
  if (!z.uuid().safeParse(id).success) throw missing();
  const [profile] = await tx<AccessProfile[]>`select id,name,description,policy,version,false as builtin
    from crm_access_profile where organization_id=${org} and id=${id} for share`;
  if (!profile) throw missing();
  return { ...profile, policy: sanitizeProfilePolicy(accessSchema.parse(profile.policy)) };
}

export async function validateAssignment(tx: TransactionSql, org: string, input: ProfileAssignment, method: Enrollment) {
  const p = await resolveProfile(tx, org, input.profileId);
  if (input.profileVersion !== p.version) throw conflict();
  if (p.id === "admin" && (!(method === "email" || method === "change") || input.confirmAdmin !== true))
    throw new ProfileError(403, "admin", "Para conceder acesso administrativo, confirme a alteração ou use o convite por e-mail.");
  const groups = unique(input.groups);
  const allowedGroups = await tx`select id from crm_team_group where organization_id=${org}
    and id=any(${tx.array(groups)}::uuid[]) for share`;
  if (allowedGroups.length !== groups.length) throw invalid("Escolha grupos desta empresa.");
  const connections = await tx<{ key: string }[]>`select connection_key as key from crm_connection_access
    where organization_id=${org} for share`;
  const granted = new Set(input.connections);
  if (connections.filter(c => granted.has(c.key)).length !== granted.size) throw invalid("Revise as conexões restritas da empresa.");
  const limited = connections.length > granted.size;
  if (p.id === "admin" && limited) throw invalid("Confirme o acesso às conexões restritas para o administrador.");
  const [confidential] = await tx`select 1 from conversation where organization_id=${org} and crm_confidential limit 1`;
  if (!Object.keys(effectiveProfilePolicy(p, limited, !!confidential).modules).length)
    throw invalid("O perfil não libera nenhum módulo com essas restrições.");
  if (p.policy.actions.includes("platformSupport")) await requireSupport(tx, org);
  await applyDepartments(tx, org, null, input, method);
  return p;
}

export async function assignProfile(tx: TransactionSql, org: string, actorUserId: string,
  memberId: string, input: ProfileAssignment, method: Enrollment, revision?: number) {
  const profile = await validateAssignment(tx, org, input, method);
  const [target] = await tx`select m.user_id,m.role,m.crm_profile_id,m.crm_access_revision,u.name,
      coalesce(p.name,m.crm_profile_id) as previous
    from member m join "user" u on u.id=m.user_id
    left join crm_access_profile p on p.organization_id=m.organization_id and p.id::text=m.crm_profile_id
    where m.organization_id=${org} and m.id=${memberId} for update of m`;
  if (!target) throw new ProfileError(404, "member", "Usuário não encontrado.");
  if (target.role === "owner" || target.user_id === actorUserId) throw denied();
  if (method === "change" && revision !== target.crm_access_revision) throw conflict();

  const admin = profile.id === "admin";
  await tx`update member set role=${admin ? "admin" : "member"}, crm_profile_id=${profile.id},
    crm_policy=${admin ? null : JSON.stringify(profile.policy)}::text::jsonb,
    crm_groups=${tx.array(unique(input.groups))}::uuid[]
    where organization_id=${org} and id=${memberId}`;
  await tx`delete from crm_connection_user where organization_id=${org} and member_id=${memberId}`;
  if (input.connections.length) await tx`insert into crm_connection_user(organization_id,connection_key,member_id)
    select ${org},connection_key,${memberId} from crm_connection_access where organization_id=${org}
      and connection_key=any(${tx.array(input.connections)}::text[])`;
  await applyDepartments(tx, org, memberId, input, method);
  const old = builtinProfiles.find(p => p.id === target.crm_profile_id)?.name ?? target.previous ??
    (target.role === "admin" ? "Administrador" : "Acesso individual");
  const change = method === "change" ? `${old} → ${profile.name}` : profile.name;
  await auditProfile(tx, org, actorUserId, `${target.name} · ${change}`);
}

export async function changeProfile(session: SessionContext, memberId: string, revision: number, input: ProfileAssignment) {
  await getSql().begin(async tx => {
    await lockOwner(tx, session);
    await assignProfile(tx, session.organizationId, session.userId, memberId, input, "change", revision);
  });
}

async function requireSupport(tx: TransactionSql, org: string) {
  const [exists] = await tx`select 1 from platform_support_destination where organization_id=${org}`;
  if (!exists) throw invalid("O atendimento de chamados não está configurado para esta empresa.");
}

const sameIds = (ids: string[], rows: { id: string }[]) => {
  const approved = new Set(ids);
  return rows.length === approved.size && rows.every(row => approved.has(row.id));
};

type SaveProfile = { name: string; description: string; policy: CrmPolicy } & (
  { op: "create" } | { op: "edit"; id: string; version: number; memberIds: string[]; inviteIds: string[] }
);
export async function saveProfile(session: SessionContext, input: SaveProfile): Promise<AccessProfile> {
  const org = session.organizationId;
  const policy = sanitizeProfilePolicy(input.policy);
  if (input.policy.actions.includes("managePermissions") ||
      (input.policy.modules.settings && input.policy.modules.settings !== "none")) throw denied();
  if (!Object.keys(policy.modules).length) throw invalid("Libere pelo menos um módulo para salvar.");
  const name = input.name.trim().replace(/\s+/g, " ");
  if ([...builtinProfiles.map(p => p.name), "Proprietário", "Membro", "Acesso individual"].some(n =>
    n.localeCompare(name, "pt-BR", { sensitivity: "base" }) === 0))
    throw invalid("Esse nome é reservado pelo CRM. Escolha outro nome.");

  return getSql().begin(async tx => {
    await lockOwner(tx, session);
    if (policy.actions.includes("platformSupport")) await requireSupport(tx, org);
    const [duplicate] = await tx`select id from crm_access_profile where organization_id=${org}
      and lower(name)=lower(${name})`;
    if (duplicate && (input.op === "create" || duplicate.id !== input.id))
      throw new ProfileError(409,"duplicate","Já existe um perfil com esse nome.");
    const description = input.description.trim();
    let saved: AccessProfile | undefined;
    if (input.op === "create") {
      [saved] = await tx<AccessProfile[]>`insert into crm_access_profile(organization_id,name,description,policy)
        values(${org},${name},${description},${JSON.stringify(policy)}::text::jsonb)
        returning id,name,description,policy,version,false as builtin`;
      await auditProfile(tx, org, session.userId, `Criou o perfil ${name}`);
    } else {
      const [current] = await tx`select id,name,version from crm_access_profile
        where organization_id=${org} and id=${input.id} for update`;
      if (!current) throw missing();
      if (current.version !== input.version) throw conflict();
      type Affected = { id: string; name: string; limited: boolean };
      const members = await tx<Affected[]>`select m.id, u.name,
        exists (select 1 from crm_connection_access c where c.organization_id=m.organization_id
          and not exists (select 1 from crm_connection_user g where g.organization_id=c.organization_id
            and g.connection_key=c.connection_key and g.member_id=m.id)) as limited
        from member m join "user" u on u.id=m.user_id where m.organization_id=${org}
        and m.crm_profile_id=${input.id} and m.role='member' for update of m`;
      const invitations = await tx<Affected[]>`select i.id, i.name,
        exists (select 1 from crm_connection_access c where c.organization_id=i.organization_id
          and not (coalesce(i.crm_assignment->'connections','[]'::jsonb) ? c.connection_key)) as limited
        from team_invite_link i
        join member m on m.id=i.inviter_id and m.organization_id=i.organization_id and m.role='owner'
        where i.organization_id=${org} and i.crm_assignment->>'profileId'=${input.id} and i.expires_at>now()
        and not exists (select 1 from "user" u where lower(u.email)=i.email) for update of i`;
      if (!sameIds(input.memberIds, members) || !sameIds(input.inviteIds, invitations)) throw conflict();
      const affected = [...members, ...invitations];
      if (affected.length) {
        const [confidential] = await tx`select 1 from conversation where organization_id=${org} and crm_confidential limit 1`;
        const model = { id: input.id, name, description, policy, version: input.version, builtin: false };
        for (const limited of [true, false]) {
          const person = affected.find(a => a.limited === limited);
          if (person && !Object.keys(effectiveProfilePolicy(model, limited, !!confidential).modules).length)
            throw invalid(`A alteração deixaria ${person.name} sem acesso a módulos. Revise as permissões e as conexões.`);
        }
      }
      [saved] = await tx<AccessProfile[]>`update crm_access_profile set name=${name},description=${description},
        policy=${JSON.stringify(policy)}::text::jsonb,version=version+1
        where organization_id=${org} and id=${input.id} returning id,name,description,policy,version,false as builtin`;
      // A mesma coluna alimenta as sessões, os filtros SQL e os trabalhos em segundo plano.
      await tx`update member set crm_policy=${JSON.stringify(policy)}::text::jsonb
        where organization_id=${org} and crm_profile_id=${input.id} and role='member'`;
      if (invitations.length) await tx`update team_invite_link
        set crm_assignment=jsonb_set(crm_assignment,'{profileVersion}',to_jsonb(${input.version+1}::integer))
        where organization_id=${org} and id=any(${tx.array(input.inviteIds)}::uuid[])`;
      await auditProfile(tx, org, session.userId, `Editou o perfil ${current.name === name ? name : current.name+" → "+name} · ${members.length} na equipe e ${invitations.length} em convites por link`);
    }
    if (!saved) throw conflict();
    return saved;
  });
}
