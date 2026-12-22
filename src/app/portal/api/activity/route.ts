import { z } from "zod";
import { getSql } from "@/lib/db";
import { mismoOrigen } from "@/server/oauth/puerta";
import {
  portalOrganization,
  portalSession,
} from "@/server/customer-portal/access";
import { academyEnabled } from "@/server/academy/access";
import { studentData } from "@/server/academy/service";
import { checkRateLimit } from "@/lib/rate-limit";
export async function POST(req: Request) {
  const org = mismoOrigen(req) && (await portalOrganization());
  const m = org && (await portalSession(org));
  if (
    !m ||
    !(await academyEnabled(m.org)) ||
    !checkRateLimit("study:" + m.org + ":" + m.id, { max: 12, windowMs: 60000 })
      .allowed
  )
    return new Response(null, { status: 403 });
  const result = z
    .object({
      courseId: z.uuid(),
      lessonId: z.uuid(),
      seconds: z.number().int().min(1).max(35),
    })
    .safeParse(await req.json().catch(() => null));
  if (!result.success) return new Response(null, { status: 400 });
  const { courseId, lessonId, seconds } = result.data;
  if (
    !(await studentData(m)).courses.some(
      (c) =>
        c.accessible &&
        c.id === courseId &&
        c.lessons.some((l) => l.id === lessonId),
    )
  )
    return new Response(null, { status: 403 });
  await getSql()`insert into academy_activity(organization_id,member_id,course_id,lesson_id,watched,heartbeat) values(${m.org},${m.id},${courseId},${lessonId},${seconds},now())
on conflict(organization_id,member_id,course_id,lesson_id) do update set watched=academy_activity.watched+least(excluded.watched,greatest(0,extract(epoch from (now()-academy_activity.heartbeat))::int)),heartbeat=now()`;
  return new Response(null, { status: 204 });
}
