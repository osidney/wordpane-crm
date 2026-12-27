import { canConfigure } from "@/lib/auth/roles";
import type { ISql } from "postgres";
import { getSql } from "@/lib/db";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { withAuth, apiError, parseBody } from "@/lib/api";
import type { SessionContext } from "@/lib/auth/session";
import { mismoOrigen } from "@/server/oauth/puerta";
import {
  nativeVisibility,
  nativeLinkFilter,
  taskVisibility,
} from "@/server/access/scope";
import { tasksEnabled } from "@/server/tasks/access";
import { prospectingEnabled } from "@/server/prospecting/access";
import { verticalActive } from "@/server/verticals/access";
import {
  recordRequest,
  recordMutation,
  type RecordKind,
} from "@/lib/record-labels";

const modules = {
  lead: "pipeline",
  project: "projects",
  prospect: "prospecting",
  task: "tasks",
  conversation: "inbox",
} as const;
const tables = {
  lead: "lead",
  project: "agency_project",
  prospect: "prospect_company",
  task: "crm_task",
  conversation: "conversation",
} as const;
const denied = () =>
  apiError(403, "permission", "Sem acesso a este registro ou etiqueta.");
function permitted(s: SessionContext, k: RecordKind, edit = false) {
  return canUseModule(s, "contacts", edit) && canUseModule(s, modules[k], edit);
}
function mayApply(pg: ISql, s: SessionContext) {
  if (
    canConfigure(s.role) &&
    canUseModule(s, "settings", true) &&
    !needsConversationFilter(s)
  )
    return pg`true`;
  return pg`(l.apply_team is null or exists(select 1 from member m where m.organization_id=l.organization_id and m.user_id=${s.userId} and l.apply_team=any(m.crm_groups)))`;
}
async function enabled(s: SessionContext, k: RecordKind) {
  const org = s.organizationId;
  if (k === "project") return verticalActive(org, "projects");
  if (k === "task") return tasksEnabled(org);
  if (k === "prospect") return prospectingEnabled(org);
  return true;
}
async function visible(
  pg: ISql,
  s: SessionContext,
  k: RecordKind,
  ids: string[],
  lock = false,
) {
  const org = s.organizationId;
  let scope = pg``,
    editable = pg`true`;
  if (k === "lead")
    scope = pg`and t.removed_from_funnel_at is null ${nativeLinkFilter(pg, s, "lead", "t")}`;
  if (k === "conversation")
    scope = pg`and not t.is_test ${nativeVisibility(pg, s, "t")}`;
  if (k === "prospect" && needsConversationFilter(s)) {
    const { memberId, policy } = s.access!;
    scope = pg`and (t.contact_id is null or crm_can_read_contact(t.organization_id,t.contact_id,${memberId},${policy?.scope ?? "all"},${policy?.triage ?? true}))`;
  }
  if (k === "task") {
    const [me] =
      await pg`select id from member where organization_id=${org} and user_id=${s.userId}`;
    if (!me) return [];
    const member = String(me.id);
    const manages = (alias: string) =>
      pg`(${pg(alias)}.creator_id=${member} or ${pg(alias)}.assignee_id=${member} or ${pg(alias)}.coassignee_ids @> array[${member}::text])`;
    const parent = pg`select 1 from crm_task p where p.organization_id=t.organization_id and p.id=t.parent_id`;
    editable = pg`coalesce(${manages("t")} or exists(${parent} and ${manages("p")}),false)`;
    scope = pg`and (${editable} or t.participant_ids @> array[${member}::text] or exists(${parent} and p.participant_ids @> array[${member}::text])) ${taskVisibility(pg, s, "t")}`;
  }
  const values =
    k === "conversation" || k === "lead"
      ? pg`${pg.array(ids)}::text[]`
      : pg`${pg.array(ids)}::uuid[]`;
  return pg<
    { id: string; editable: boolean }[]
  >`select t.id::text as id,${editable} as editable from ${pg(tables[k])} t where t.organization_id=${org} and t.id=any(${values}) ${scope} ${lock ? pg`for share of t` : pg``}`;
}
export const GET = withAuth(async (s, req: Request) => {
  const p = new URL(req.url).searchParams;
  const parsed = recordRequest.safeParse({
    kind: p.get("kind"),
    ids: p.getAll("id"),
    detail: p.has("detail"),
  });
  if (!parsed.success) return apiError(422, "labels", "Registro inválido.");
  const { kind, ids, detail } = parsed.data;
  if (!permitted(s, kind) || !(await enabled(s, kind))) return denied();
  const pg = getSql(),
    org = s.organizationId;
  const records = await visible(pg, s, kind, ids);
  if (!records.length) return denied();
  const allowed = records.map((r) => r.id);
  const links =
    await pg`select r.record_id as id,r.label_id as label from crm_record_label r join crm_label l on l.organization_id=r.organization_id and l.id=r.label_id where r.organization_id=${org} and r.record_kind=${kind} and r.record_id=any(${pg.array(allowed)}::text[]) and not l.archived`;
  const labels =
    await pg`select id,name,category,color,hex,0 as count,0 as won,${mayApply(pg, s)} as allowed from crm_label l where organization_id=${org} and not archived order by category,name`;
  const history = detail
    ? await pg`select l.name,h.added,h.created_at as at,u.name as author from crm_record_label_history h join crm_label l on l.organization_id=h.organization_id and l.id=h.label_id left join "user" u on u.id=h.actor where h.organization_id=${org} and h.record_kind=${kind} and h.record_id=${allowed[0]!} order by h.created_at desc limit 30`
    : [];
  return Response.json(
    {
      links,
      labels,
      history,
      edit: detail && permitted(s, kind, true) && records[0]!.editable,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
export const POST = withAuth(async (s, req: Request) => {
  if (!mismoOrigen(req)) return denied();
  const parsed = await parseBody(req, recordMutation);
  if (!parsed.ok) return parsed.response;
  const { kind, id, labelId, add } = parsed.data,
    org = s.organizationId;
  if (!permitted(s, kind, true) || !(await enabled(s, kind))) return denied();
  const ok = await getSql().begin(async (tx) => {
    const [record] = await visible(tx, s, kind, [id], true);
    if (!record?.editable) return false;
    const [label] =
      await tx`select id from crm_label l where organization_id=${org} and id=${labelId} and not archived and ${mayApply(tx, s)} for share`;
    if (!label) return false;
    const changed = add
      ? await tx`insert into crm_record_label(organization_id,record_kind,record_id,label_id) values(${org},${kind},${record.id},${labelId}) on conflict do nothing returning label_id`
      : await tx`delete from crm_record_label where organization_id=${org} and record_kind=${kind} and record_id=${record.id} and label_id=${labelId} returning label_id`;
    if (changed.length)
      await tx`insert into crm_record_label_history(organization_id,record_kind,record_id,label_id,actor,added) values(${org},${kind},${record.id},${labelId},${s.userId},${add})`;
    return true;
  });
  return ok ? Response.json({ ok }) : denied();
});
