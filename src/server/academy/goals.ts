import { getSql } from "@/lib/db";
import type { PortalMember } from "@/server/customer-portal/access";
import { defaults, type Goal, type PersonalGoal } from "@/lib/academy-plan";
import type { z } from "zod";
import type { goalSchema } from "./rules";

async function week(org: string, member?: string) {
  const sql = getSql();
  return sql<{ memberId: string; completed: number }[]>`
    select p.member_id "memberId",count(*)::int completed
    from academy_progress p join academy_course c
      on c.organization_id=p.organization_id and c.id=p.course_id
    where p.organization_id=${org} and p.done and c.data->>'published'='true'
      ${member ? sql`and p.member_id=${member}` : sql``}
      and p.completed_at >= date_trunc('week', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'
      and exists (select 1 from jsonb_array_elements(c.data->'lessons') l where l->>'id'=p.lesson_id::text)
    group by p.member_id`;
}

export async function adminGoals(org: string) {
  const sql = getSql();
  const [completions, members, [rules]] = await Promise.all([
    week(org),
    sql<{ id: string; personal: number | null }[]>`
      select m.id, g.weekly_goal personal from customer_portal_member m
      join contact c on c.organization_id=m.organization_id and c.id=m.contact_id
      left join academy_goal g on g.organization_id=m.organization_id and g.member_id=m.id
      where m.organization_id=${org} and m.active and c.archived_at is null`,
    sql`select weekly_goal,idle_days from academy_rules where organization_id=${org}`,
  ]);
  const counts = new Map(completions.map((r) => [r.memberId, r.completed]));
  const goals: Goal[] = members.map(({ id, personal }) => ({
    memberId: id,
    target: personal ?? rules?.weekly_goal ?? defaults.weeklyGoal,
    completed: counts.get(id) ?? 0,
  }));
  return { goals, idleDays: Number(rules?.idle_days ?? defaults.idleDays) };
}

export async function personalGoal(m: PortalMember): Promise<PersonalGoal> {
  const sql = getSql();
  const [[row], [count]] = await Promise.all([
    sql`select g.weekly_goal, g.muted, g.whatsapp, r.weekly_goal school
      from customer_portal_member m
      left join academy_goal g on g.organization_id=m.organization_id and g.member_id=m.id
      left join academy_rules r on r.organization_id=m.organization_id
      where m.organization_id=${m.org} and m.id=${m.id} and m.active`,
    week(m.org, m.id),
  ]);
  return {
    personal: row?.weekly_goal ?? null,
    school: row?.school ?? defaults.weeklyGoal,
    completed: count?.completed ?? 0,
    muted: !!row?.muted,
    whatsapp: !!row?.whatsapp,
  };
}

export async function saveGoal(m: PortalMember, goal: z.infer<typeof goalSchema>) {
  const rows = await getSql()`
    insert into academy_goal(organization_id,member_id,weekly_goal,muted,whatsapp)
    select m.organization_id,m.id,${goal.personal},${goal.muted},${!goal.muted && goal.whatsapp}
    from customer_portal_member m
    where m.organization_id=${m.org} and m.id=${m.id} and m.active
    on conflict (organization_id,member_id) do update set
      weekly_goal=excluded.weekly_goal, muted=excluded.muted, whatsapp=excluded.whatsapp, updated_at=now()
    returning member_id`;
  return !!rows.length;
}
