import { z } from "zod";
import { getSql } from "@/lib/db";
import { withAuth, apiError, parseBody } from "@/lib/api";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { mismoOrigen } from "@/server/oauth/puerta";
import { workflowSchema } from "@/lib/label-workflows";

const current = z.object({ id: z.uuid(), version: z.int().positive() });
const schema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("save"),
    config: workflowSchema,
    current: current.optional(),
  }),
  z.object({
    op: z.literal("simulate"),
    config: workflowSchema,
    text: z.string().max(2000),
    labels: z.array(z.uuid()).max(100),
    stage: z.string().max(160),
  }),
  current.extend({ op: z.literal("toggle"), active: z.boolean() }),
  current.extend({ op: z.literal("delete") }),
]);
async function operator(s: SessionContext) {
  if (
    !canUseModule(s, "settings", true) ||
    !canUseModule(s, "contacts", true) ||
    needsConversationFilter(s)
  )
    return;
  const [m] = await getSql()<
    { id: string }[]
  >`select id from member where organization_id=${s.organizationId} and user_id=${s.userId} and not team_invitation_pending and (role='owner' or (role='admin' and crm_policy is null))`;
  return m?.id;
}
const denied = () =>
  apiError(
    403,
    "permission",
    "Somente proprietários e administradores sem restrições podem gerenciar fluxos.",
  );
export const GET = withAuth(async (s) => {
  const owner = await operator(s);
  if (!owner) return denied();
  const org = s.organizationId,
    pg = getSql(),
    scope = s.role === "owner" ? pg`` : pg`and event<>'conversion'`;
  const [labels, members, stages, rules, history] = await Promise.all([
    pg`select id,name,crm_workflow_writable(l) writable from crm_label l where organization_id=${org} and not archived order by name`,
    pg`select m.id,u.name from member m join "user" u on m.user_id=u.id where m.organization_id=${org} and not m.team_invitation_pending order by u.name`,
    pg`select st.id,concat_ws(' · ',f.name,st.name) as name,st.kind from pipeline_stage st left join sales_funnel f on f.organization_id=st.organization_id and f.id=st.funnel_id where st.organization_id=${org} order by f.name,st.position`,
    pg`select id,active,version,config from crm_label_workflow where organization_id=${org} ${scope} order by updated_at desc`,
    pg`select j.id,j.name,j.event,j.state,j.summary,j.created_at,c.name contact from crm_label_run j left join contact c on c.organization_id=j.organization_id and c.id=j.contact_id and c.archived_at is null where j.organization_id=${org} ${scope} order by j.created_at desc limit 50`,
  ]);
  return Response.json({
    owner,
    labels,
    members,
    stages,
    rules,
    history,
    marketing: s.role === "owner",
  });
});
export const POST = withAuth(async (s, req: Request) => {
  if (!mismoOrigen(req)) return denied();
  const owner = await operator(s);
  if (!owner) return denied();
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const q = parsed.data,
    org = s.organizationId,
    pg = getSql(),
    scope = s.role === "owner" ? pg`` : pg`and event<>'conversion'`;
  const conflict = () =>
    apiError(
      409,
      "workflow",
      "A regra mudou ou ficou indisponível. Atualize a lista e confira as permissões.",
    );
  if (q.op === "delete" || q.op === "toggle") {
    const rows =
      q.op === "delete"
        ? await pg`delete from crm_label_workflow where organization_id=${org} and id=${q.id} and version=${q.version} ${scope} returning id`
        : await pg`update crm_label_workflow set active=${q.active},version=version+1,updated_at=now(),owner_id=${owner}
 where organization_id=${org} and id=${q.id} and version=${q.version} ${scope}
 and (not ${q.active}::boolean or crm_workflow_allowed(${org},${owner},config)) returning id`;
    return rows.length ? Response.json({ ok: true }) : conflict();
  }
  const c = q.config,
    json = JSON.stringify(c);
  const [valid] =
    await pg`select crm_workflow_allowed(${org},${owner},${json}::text::jsonb) as ok`;
  if (!valid?.ok)
    return apiError(
      422,
      "workflow",
      "Verifique as etiquetas, etapas do mesmo funil, módulos ativos e permissões da equipe.",
    );
  if (q.op === "simulate") {
    const [result] =
      await pg`select crm_workflow_matches(${json}::text::jsonb,${q.text},${q.labels}::text[],${q.stage},${c.sourceLabel ?? null}) as matches`;
    return Response.json(result);
  }
  const rows = q.current
    ? await pg`update crm_label_workflow set name=${c.name},event=${c.event},config=${json}::text::jsonb,owner_id=${owner},version=version+1,updated_at=now()
 where organization_id=${org} and id=${q.current.id} and version=${q.current.version} ${scope} returning id`
    : await pg`insert into crm_label_workflow(organization_id,owner_id,name,event,config) values(${org},${owner},${c.name},${c.event},${json}::text::jsonb) returning id`;
  return rows.length ? Response.json({ ok: true }) : conflict();
});
