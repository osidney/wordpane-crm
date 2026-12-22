import { sql } from "drizzle-orm";
import type { Exam } from "@/lib/academy";
import type { PortalMember } from "@/server/customer-portal/access";

export function prerequisite(m: PortalMember) {
  return sql`(coalesce(academy_course.data->>'prerequisite','')='' or not exists (
 with recursive chain(id) as (
 select nullif(academy_course.data->>'prerequisite','')::uuid
 union
 select nullif(prev.data->>'prerequisite','')::uuid from chain join academy_course prev on prev.organization_id=${m.org} and prev.id=chain.id)
 select 1 from chain left join academy_course pc on pc.organization_id=${m.org} and pc.id=chain.id
 where chain.id is not null and (pc.id is null or jsonb_array_length(pc.data->'lessons')=0 or exists(
 select 1 from jsonb_array_elements(pc.data->'lessons') l where not exists (
 select 1 from academy_progress p where p.organization_id=pc.organization_id and p.course_id=pc.id and p.member_id=${m.id} and p.lesson_id=(l->>'id')::uuid and p.done))
 or (pc.data ? 'exam' and not exists (
 select 1 from academy_attempt aa where aa.organization_id=pc.organization_id and aa.course_id=pc.id and aa.member_id=${m.id} and aa.revision=(pc.data->'exam'->>'revision')::uuid and aa.passed)))
 ))`;
}
export function grade(exam: Exam, answers: number[]) {
  if (
    answers.length !== exam.questions.length ||
    exam.questions.some(
      (q, i) =>
        !Number.isInteger(answers[i]) ||
        answers[i]! < 0 ||
        answers[i]! >= q.options.length,
    )
  )
    return null;
  const score = Math.floor(
    (100 * exam.questions.filter((q, i) => answers[i] === q.correct).length) /
      exam.questions.length,
  );
  return { score, passed: score >= exam.minimum };
}
