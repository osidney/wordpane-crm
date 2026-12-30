import { z } from "zod";
import { withAuth, apiError, parseBody } from "@/lib/api";
import { accessSchema, canUseModule, hasPermission, moduleKeys } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";
import { mismoOrigen } from "@/server/oauth/puerta";
import { publish } from "@/server/events/bus";
import { auditProfile } from "@/server/team/access-profiles";

const input = z.discriminatedUnion("op", [
  z.object({ op: z.literal("group"), name: z.string().trim().min(1).max(80) }),
  z.object({ op: z.literal("member"), memberId: z.string().min(1).max(160), policy: accessSchema.nullable(), groups: z.array(z.uuid()).max(30),
    revision: z.number().int().positive().optional(), detach: z.boolean().optional() }),
]);
const denied = () => apiError(403, "permission", "Você não tem acesso às permissões da equipe.");

export const GET = withAuth(async (s) => {
  if (!hasPermission(s, "managePermissions")) return denied();
  const db = getSql();
  const [members, groups, support] = await Promise.all([
    db`select m.id, u.name, m.role, m.crm_policy as policy, m.crm_groups as groups, m.user_id = ${s.userId} as current,
       m.crm_profile_id as "profileId",m.crm_access_revision as revision
       from member m join "user" u on u.id=m.user_id where m.organization_id=${s.organizationId} order by u.name`,
    db`select id,name from crm_team_group where organization_id=${s.organizationId} order by name`,
    db`select 1 from platform_support_destination where organization_id=${s.organizationId}`,
  ]);
  return Response.json({ members, groups, support: support.length > 0 && s.role === "owner", owner: s.role === "owner" }, { headers: { "Cache-Control": "private, no-store" } });
});

export const POST = withAuth(async (s, req: Request) => {
  if (!mismoOrigen(req) || !hasPermission(s, "managePermissions")) return denied();
  const result = await parseBody(req, input);
  if (!result.ok) return result.response;
  const command = result.data, org = s.organizationId;
  const db = getSql();
  if (command.op === "group") {
    const [group] = await db`insert into crm_team_group(organization_id,name) values(${org},${command.name})
      on conflict(organization_id,name) do nothing returning id,name`;
    return group ? Response.json({ group }, { status: 201 }) : apiError(409, "group", "Já existe um grupo com esse nome.");
  }
  const response = await db.begin(async tx => {
    const [member] = await tx`select user_id, role, crm_policy, crm_profile_id, crm_access_revision from member
      where organization_id=${org} and id=${command.memberId} for update`;
    if (!member) return apiError(404, "missing", "Membro não encontrado.");
    if (member.role === "owner" || member.user_id === s.userId) return denied();
    if (member.crm_profile_id && s.role !== "owner") return denied();
    if ((command.revision !== undefined && command.revision !== member.crm_access_revision) ||
        (member.crm_profile_id && (!command.detach || !command.revision)))
      return apiError(409, "stale", "Confira o perfil atual e confirme a mudança para permissões individuais.");
    if (s.role !== "owner" && (member.role === "admin" || member.crm_policy?.actions?.includes("managePermissions") ||
      member.crm_policy?.actions?.includes("platformSupport") ||
      !command.policy || command.policy.scope === "all" || command.policy.triage ||
      command.policy.actions.some(action => action === "managePermissions" || action === "platformSupport" || !hasPermission(s, action)) ||
      moduleKeys.some(key => {
        const grant = command.policy?.modules[key];
        return grant && grant !== "none" && !canUseModule(s, key, grant === "operate");
      }))) return denied();
    const groups = [...new Set(command.groups)];
    const available = await tx`select id from crm_team_group where organization_id=${org} and id=any(${tx.array(groups)}::uuid[])`;
    if (available.length !== groups.length) return apiError(422,"group","Selecione grupos da equipe atual.");
    await tx`update member set crm_profile_id=null, crm_policy=${command.policy === null ? null : JSON.stringify(command.policy)}::text::jsonb,
      crm_groups=${tx.array(groups)}::uuid[] where organization_id=${org} and id=${command.memberId}`;
    const [person] = await tx`select name from "user" where id=${member.user_id}`;
    await auditProfile(tx, org, s.userId, `${person?.name ?? "Usuário"} · ${member.crm_profile_id ? "Desvinculou o perfil e aplicou permissões individuais" : "Atualizou as permissões individuais"}`);
    return Response.json({ ok: true });
  });
  if (response.ok) publish(org, { type: "assignment.changed", data: { email: false } });
  return response;
});
