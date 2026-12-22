"use server";
import { getSql } from "@/lib/db";
import { getSessionOrNull } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { tasksEnabled } from "@/server/tasks/access";
import { triggers } from "@/components/task-flows/kinds";
import { materialize, type Flow } from "./store";
import { z } from "zod";

async function viewer() {
  const s = await getSessionOrNull();
  if (
    !s ||
    !canUseModule(s, "tasks", true) ||
    !(await tasksEnabled(s.organizationId))
  )
    return null;
  const [m] =
    await getSql()`select id,role from member where organization_id=${s.organizationId} and user_id=${s.userId} and not team_invitation_pending`;
  if (!m) return null;
  return {
    org: s.organizationId,
    owner: m.role === "owner",
    member: String(m.id),
  };
}
type Option = { id: string; name: string };
export async function flowPanel() {
  const me = await viewer();
  if (!me) return null;
  const { org, member, owner } = me,
    pg = getSql();
  const models = await pg<
    (Flow & { active: boolean; count: number })[]
  >`select f.*,f.enabled_at is not null active,(select count(*)::int from task_flow_run r where r.organization_id=f.organization_id and r.flow_id=f.id) count from task_flow f where f.organization_id=${org} and f.creator_id=${member} order by f.created_at desc`;
  const stages = owner
    ? await pg<
        Option[]
      >`select p.id,concat(f.name,' · ',p.name) name from pipeline_stage p join sales_funnel f on f.organization_id=p.organization_id and f.id=p.funnel_id where p.organization_id=${org} order by f.name,p.position`
    : [];
  const plans = owner
    ? await pg<
        Option[]
      >`select id,data->>'name' name from commerce_plan where organization_id=${org} order by name`
    : [];
  const runs = owner
    ? await pg<
        {
          id: string;
          name: string;
          title: string;
          client_label: string | null;
        }[]
      >`select t.id,c.name,t.title,r.client_label from task_flow_run r join task_flow f on f.id=r.flow_id and f.organization_id=r.organization_id join contact c on c.organization_id=r.organization_id and c.id=r.contact_id join crm_task t on t.organization_id=r.organization_id and t.id=r.task_id where r.organization_id=${org} and f.creator_id=${member} and c.archived_at is null order by r.created_at desc`
    : [];
  return {
    org,
    member,
    owner,
    models: [...models].map(
      ({
        id,
        title,
        steps,
        trigger_kind,
        due_days,
        stage_id,
        plan_id,
        count,
        active,
      }) => ({
        id,
        title,
        steps,
        trigger_kind,
        due_days,
        stage_id,
        plan_id,
        count,
        active,
      }),
    ),
    stages: [...stages],
    plans: [...plans],
    runs: [...runs],
  };
}
export async function findFlowClient(search: string) {
  const me = await viewer();
  if (!me?.owner || typeof search !== "string" || search.trim().length < 2)
    return [];
  return [
    ...(await getSql()<
      Option[]
    >`select id,concat(name,' · ',coalesce(right(phone,4),right(id,5))) name from contact where organization_id=${me.org} and archived_at is null and name ilike ${"%" + search.trim().slice(0, 80) + "%"} order by name limit 20`),
  ];
}
const id = z.uuid(),
  ref = z.string().min(1).max(255),
  title = z.string().trim().min(1).max(180);
const command = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("save"),
    id: id.optional(),
    title,
    steps: z.array(title).max(40),
    trigger_kind: z.enum(
      Object.keys(triggers) as [
        keyof typeof triggers,
        ...(keyof typeof triggers)[],
      ],
    ),
    due_days: z.number().int().min(1).max(365),
    stage_id: ref.nullable(),
    plan_id: ref.nullable(),
  }),
  z.object({ kind: z.literal("run"), id, contact: ref.nullable(), key: id }),
  z.object({ kind: z.literal("enable"), id, value: z.boolean() }),
  z.object({ kind: z.literal("share"), id, label: title.nullable() }),
  z.object({ kind: z.literal("remove"), id }),
]);
export async function editFlow(
  org: string,
  member: string,
  raw: z.input<typeof command>,
) {
  const actor = await viewer(),
    data = command.safeParse(raw);
  if (!actor || actor.org !== org || actor.member !== member || !data.success)
    return false;
  const op = data.data;
  return getSql().begin(async (tx) => {
    if (op.kind === "save") {
      if (!actor.owner && op.trigger_kind !== "manual") return false;
      if (
        op.trigger_kind === "lead" &&
        !(
          await tx`select from pipeline_stage where organization_id=${org} and id=${op.stage_id}`
        ).length
      )
        return false;
      if (
        op.plan_id &&
        !(
          await tx`select from commerce_plan where organization_id=${org} and id=${op.plan_id}`
        ).length
      )
        return false;
      if (op.id)
        return !!(
          await tx`update task_flow set title=${op.title},steps=${JSON.stringify(op.steps)}::text::jsonb,trigger_kind=${op.trigger_kind},due_days=${op.due_days},stage_id=${op.stage_id},plan_id=${op.plan_id},enabled_at=null where organization_id=${org} and creator_id=${member} and id=${op.id} returning id`
        )[0];
      await tx`insert into task_flow(organization_id,creator_id,title,steps,trigger_kind,due_days,stage_id,plan_id) values(${org},${member},${op.title},${JSON.stringify(op.steps)}::text::jsonb,${op.trigger_kind},${op.due_days},${op.stage_id},${op.plan_id})`;
      return true;
    }
    if (op.kind === "share") {
      if (!actor.owner) return false;
      return !!(
        await tx`update task_flow_run r set client_label=${op.label} from task_flow f where r.task_id=${op.id} and r.organization_id=${org} and f.organization_id=${org} and f.id=r.flow_id and f.creator_id=${member} and r.contact_id is not null returning r.task_id`
      )[0];
    }
    const [f] = await tx<
      Flow[]
    >`select * from task_flow where organization_id=${org} and id=${op.id} and creator_id=${member} for update`;
    if (!f) return false;
    if (op.kind === "run") {
      if (
        op.contact &&
        (!actor.owner ||
          !(
            await tx`select from contact where organization_id=${org} and id=${op.contact} and archived_at is null`
          ).length)
      )
        return false;
      await materialize(
        tx,
        { ...f, trigger_kind: "manual" },
        { key: "manual:" + op.key, ref: op.contact, contact: op.contact },
      );
    } else if (op.kind === "enable") {
      if (!actor.owner || f.trigger_kind === "manual") return false;
      await tx`update task_flow set enabled_at=case when ${op.value} then now() else null end where organization_id=${org} and id=${f.id}`;
    } else
      await tx`delete from task_flow where organization_id=${org} and id=${f.id}`;
    return true;
  });
}
