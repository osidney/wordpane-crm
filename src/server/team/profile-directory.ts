import { getSql } from "@/lib/db";
import { accessSchema } from "@/lib/auth/crm-access";
import { directorySchema } from "@/lib/settings-center";
import { builtinProfiles, type AccessProfile, type ProfileDirectory, type ProfileMember } from "@/lib/auth/access-profiles";
import { connectionAccessSettings } from "@/server/channels/connection-access";
import type { SessionContext } from "@/lib/auth/session";
import { ProfileError } from "./access-profiles";

export async function profileDirectory(s: SessionContext): Promise<ProfileDirectory> {
  if (s.role !== "owner") throw new ProfileError(403, "permission", "Apenas o proprietário pode gerenciar os perfis.");
  const org = s.organizationId;
  const db = getSql();
  const [custom, rows, groups, connections, pending, history, [config], [features], keys] = await Promise.all([
    db<AccessProfile[]>`select id,name,description,policy,version,false as builtin from crm_access_profile
      where organization_id=${org} order by lower(name),id`,
    db<Omit<ProfileMember, "departments">[]>`select m.id,u.name,u.email,m.role,m.crm_profile_id as "profileId",
      m.crm_policy as policy, m.crm_groups as groups, m.user_id=${s.userId} as current,
      m.team_invitation_pending as "invitationPending", m.crm_access_revision as revision,
      array(select g.connection_key from crm_connection_user g where g.organization_id=m.organization_id
        and g.member_id=m.id order by g.connection_key) as connections
      from member m join "user" u on u.id=m.user_id where m.organization_id=${org} order by u.name,m.id`,
    db<ProfileDirectory["groups"]>`select id,name from crm_team_group where organization_id=${org} order by name`,
    connectionAccessSettings(org),
    db<ProfileDirectory["pending"]>`select i.id,i.name,i.crm_assignment->>'profileId' as "profileId" from team_invite_link i
      join member m on m.organization_id=i.organization_id and m.id=i.inviter_id and m.role='owner'
      where i.organization_id=${org} and i.crm_assignment is not null and i.expires_at>now()
      and not exists (select 1 from "user" u where lower(u.email)=i.email) order by i.name`,
    db<ProfileDirectory["history"]>`select a.id::text,coalesce(u.name,'Sistema') as actor,
      a.action as description,a.created_at as "createdAt" from crm_settings_activity a left join "user" u on u.id=a.actor
      where a.organization_id=${org} and a.access_event order by a.id desc limit 100`,
    db`select value,revision from crm_preference where organization_id=${org} and section='departments' and subject=''`,
    db`select exists(select 1 from conversation where organization_id=${org} and crm_confidential) as confidential,
      exists(select 1 from platform_support_destination where organization_id=${org}) as support`,
    db<{ key: string }[]>`select connection_key as key from crm_connection_access where organization_id=${org}`,
  ]);
  const departments = directorySchema.parse(config?.value ?? []).filter(d => d.active);
  const accounts = connections.accounts.map(({ key, channel, name, restricted }) => ({ key, channel, name, restricted }));
  // Uma conexão desativada pode ainda proteger o histórico de uma conversa.
  for (const { key } of keys) if (!accounts.some(a => a.key === key))
    accounts.push({ key, name: key, channel: "Histórico", restricted: true });
  return {
    profiles: [...builtinProfiles, ...custom.map(p => ({ ...p, policy: accessSchema.parse(p.policy) }))],
    members: rows.map(m => ({ ...m, departments: departments.filter(d => d.members.includes(m.id)).map(d => d.id) })),
    groups, connections: accounts, pending, history,
    departments: departments.map(({ id, name }) => ({ id, name })),
    departmentRevision: Number(config?.revision ?? 0),
    confidential: !!features?.confidential, support: !!features?.support,
  };
}
