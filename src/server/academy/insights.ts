import { defaults } from "@/lib/academy-plan";
import { getSql } from "@/lib/db";
export async function recordQuestion(
  org: string,
  course: string,
  lesson: string,
  member: string,
) {
  await getSql()`insert into academy_activity(organization_id,course_id,lesson_id,member_id,questions) values(${org},${course},${lesson},${member},1)
on conflict(organization_id,member_id,course_id,lesson_id) do update set questions=academy_activity.questions+1`;
}
export async function insights(org: string, finance: boolean) {
  const sql = getSql();
  const [rules] =
    await sql`select reminders,news,support,start_days,idle_days,reminder_channel,
      reminder_interval,reminder_limit,weekly_goal from academy_rules where organization_id=${org}`;
  const idleDays = Number(rules?.idle_days ?? defaults.idleDays);
  const lessons = await sql<
    {
      course: string;
      lesson: string;
      started: number;
      done: number;
      inactive: number;
      seconds: number;
      questions: number;
    }[]
  >`
 with metrics as (
 select course_id, lesson_id, count(*)::int started,count(*) filter(where done)::int done,count(*) filter(where not done and updated_at <= now()-${idleDays}::int * interval '1 day')::int inactive from academy_progress where organization_id=${org} group by 1,2
 ), usage as (select course_id,lesson_id,sum(watched)::int seconds,sum(questions)::int questions from academy_activity where organization_id=${org} group by 1,2)
 select c.data->>'title' course,l->>'title' lesson,coalesce(started,0) started,coalesce(done,0) done,coalesce(inactive,0) inactive,coalesce(seconds,0) seconds,coalesce(questions,0) questions
 from academy_course c cross join lateral jsonb_array_elements(c.data->'lessons') l
 left join metrics m on m.course_id=c.id and m.lesson_id::text=l->>'id'
 left join usage u on u.course_id=c.id and u.lesson_id::text=l->>'id'
 where c.organization_id=${org} order by inactive desc,questions desc,course,lesson`;
  const [scores] =
    await sql`select count(*)::int attempts,round(avg(score))::int score,count(*) filter(where passed)::int passed from academy_attempt where organization_id=${org}`;
  const weeks = await sql<
    { day: string; total: number }[]
  >`select to_char(w,'DD/MM') as "day",count(g.id)::int total from generate_series(date_trunc('week',now())-interval '7 weeks',date_trunc('week',now()),interval '1 week') w left join academy_grant g on g.organization_id=${org} and g.member_id is not null and g.created_at>=w and g.created_at<w+interval '1 week' group by w order by w`;
  const [resumptions] = await sql`
    with latest as (
      select member_id, course_id, max(created_at) sent
      from academy_notice where organization_id=${org} and state='done'
        and split_part(event,':',1) in ('start','resume')
      group by member_id,course_id
    )
    select count(*)::int contacted, count(*) filter(where exists (
      select 1 from academy_progress p where p.organization_id=${org}
        and p.member_id=latest.member_id and p.course_id=latest.course_id
        and p.updated_at > latest.sent
    ))::int returned from latest`;
  const [events] =
    await sql`select count(*) filter(where state='done')::int done,count(*) filter(where state='failed')::int failed from academy_notice where organization_id=${org}`;
  const revenue = finance
    ? (
        await sql`select coalesce(sum(b.amount),0) cents from academy_offer a join commerce_contract c on c.organization_id=a.organization_id and c.plan_id=a.plan_id join commerce_order o on o.organization_id=c.organization_id and o.contract_id=c.id join commerce_bill b on b.organization_id=o.organization_id and b.order_id=o.id and b.environment=o.environment where a.organization_id=${org} and b.environment='production' and o.state='ready' and b.status in ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH')`
      )[0]?.cents
    : null;
  return {
    lessons,
    weeks,
    score: scores?.score ?? null,
    attempts: scores?.attempts ?? 0,
    passed: scores?.passed ?? 0,
    revenue: revenue == null ? null : Number(revenue),
    rules: {
      support: !!rules?.support,
      news: !!rules?.news,
      reminders: !!rules?.reminders,
      startDays: Number(rules?.start_days ?? defaults.startDays),
      idleDays,
      weeklyGoal: Number(rules?.weekly_goal ?? defaults.weeklyGoal),
      repeatDays: Number(rules?.reminder_interval ?? defaults.repeatDays),
      limit: Number(rules?.reminder_limit ?? defaults.limit),
      channel: rules?.reminder_channel === "whatsapp" ? "whatsapp" as const : "email" as const,
    },
    contacted: Number(resumptions?.contacted ?? 0),
    returned: Number(resumptions?.returned ?? 0),
    done: events?.done ?? 0,
    failed: events?.failed ?? 0,
  };
}
