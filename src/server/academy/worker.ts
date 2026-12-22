import { createHash } from "node:crypto";
import { getSql } from "@/lib/db";
import { canConfigure } from "@/lib/auth/roles";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { readCrmAccess } from "@/server/access/scope";
import { createTask } from "@/server/tasks/service";
import { tasksEnabled } from "@/server/tasks/access";
import { portalUrl, type PortalMember } from "@/server/customer-portal/access";
import { sendAccountEmail } from "@/server/mail/smtp";
import { studentData } from "./service";

export async function academyTick() {
  const db = getSql();
  const candidates = await db<
    (PortalMember & {
      userId: string;
      ownerRole: string;
      course: string;
      event: string;
    })[]
  >`
 select m.id,m.organization_id org,m.contact_id "contactId",m.role,m.email,p.name,r.user_id "userId",staff.role "ownerRole",c.id course,e.event
 from academy_rules r
 join member staff on staff.organization_id=r.organization_id and staff.user_id=r.user_id
 join settings_module sm on sm.organization_id=r.organization_id and sm.module='academy'
 join settings_module sp on sp.organization_id=r.organization_id and sp.module='customer_portal'
 join customer_portal_member m on m.organization_id=r.organization_id and m.active
 join contact p on p.organization_id=m.organization_id and p.id=m.contact_id and p.archived_at is null
 join academy_course c on c.organization_id=m.organization_id and c.data->>'published'='true'
 left join lateral (select max(updated_at) last_at,count(*) filter(where done) completed from academy_progress where organization_id=m.organization_id and member_id=m.id and course_id=c.id and lesson_id::text in (select l->>'id' from jsonb_array_elements(c.data->'lessons') l)) a on true
 left join lateral (select min(greatest(g.created_at,g.starts_at)) since from academy_grant g where g.organization_id=m.organization_id and g.course_id=c.id and g.member_id=m.id and (g.ends_at is null or g.ends_at>now())) g on true
 cross join lateral (values
 ('support',r.support and exists(select 1 from academy_attempt x where x.organization_id=m.organization_id and x.member_id=m.id and x.course_id=c.id and x.revision::text=c.data->'exam'->>'revision' having count(*)>=2 and not bool_or(passed))),
 ('news:'||c.lesson_added_at::text,r.news and c.lesson_added_at>r.changed_at and c.lesson_added_at>coalesce(g.since,a.last_at) and (a.last_at is null or a.last_at<c.lesson_added_at)),
 ('start',r.reminders and a.last_at is null and g.since<=now()-interval '3 days'),
 ('resume',r.reminders and a.last_at<now()-interval '7 days' and a.completed<jsonb_array_length(c.data->'lessons'))
 ) e(event,eligible)
 where (r.reminders or r.support or r.news) and e.eligible and not exists(select 1 from academy_notice n where n.organization_id=m.organization_id and n.member_id=m.id and n.course_id=c.id and n.event=e.event)
 order by random() limit 30`;
  for (const m of candidates) {
    const { userId, ownerRole: role, org, course, event } = m;
    const actor = {
      userId,
      role,
      organizationId: org,
      access: role === "owner" ? undefined : await readCrmAccess(org, userId),
    };
    if (
      !canConfigure(role) ||
      needsConversationFilter(actor) ||
      !canUseModule(actor, "settings", true)
    )
      continue;
    if (
      event === "support" &&
      (!canUseModule(actor, "tasks", true) || !(await tasksEnabled(org)))
    )
      continue;
    const allowed = (await studentData(m)).courses.find(
      (c) => c.id === course && c.accessible,
    );
    if (!allowed) continue;
    const claim =
      await db`insert into academy_notice(organization_id,member_id,course_id,event) select ${org},${m.id},${course},${event} from academy_rules where organization_id=${org} and user_id=${userId} and case when ${event}='support' then support when ${event} like 'news:%' then news else reminders end on conflict do nothing returning event`;
    if (!claim.length) continue;
    let ok = false;
    try {
      if (event === "support") {
        const key = createHash("sha256")
          .update([org, m.id, course, event].join("/"))
          .digest("hex");
        const requestId = [
          key.slice(0, 8),
          key.slice(8, 12),
          "4" + key.slice(13, 16),
          "a" + key.slice(17, 20),
          key.slice(20, 32),
        ].join("-");
        await createTask(actor, {
          requestId,
          title: ("Acompanhar aluno · " + allowed.title).slice(0, 120),
          description:
            "Duas tentativas sem aprovação. Verifique se o aluno precisa de ajuda.",
          links: [{ kind: "contact", id: m.contactId }],
        });
        ok = true;
      } else {
        ok = !!(await sendAccountEmail({
          org,
          to: m.email,
          name: m.name,
          kind: event.startsWith("news:") ? "academyNews" : "academyReminder",
          url: portalUrl("?guia=cursos&curso=" + course),
        }));
      }
    } catch {
      ok = false;
    }
    await db`update academy_notice set state=${ok ? "done" : "failed"} where organization_id=${org} and member_id=${m.id} and course_id=${course} and event=${event}`;
  }
}
export function startAcademyWorker() {
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1") return;
  let busy = false;
  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await academyTick();
    } catch {
      console.warn("[academy] ciclo adiado");
    } finally {
      busy = false;
    }
  }, 600000).unref();
}
