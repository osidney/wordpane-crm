import { createHash } from "node:crypto";
import { getSql } from "@/lib/db";
import { isUazGroup } from "@/lib/uaz-account";
import { canConfigure } from "@/lib/auth/roles";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { readCrmAccess } from "@/server/access/scope";
import { createTask } from "@/server/tasks/service";
import { tasksEnabled } from "@/server/tasks/access";
import { portalUrl, type PortalMember } from "@/server/customer-portal/access";
import { sendAccountEmail } from "@/server/mail/smtp";
import { studentData } from "./service";

async function whatsappTarget(member: PortalMember, ownerId: string, changed: string) {
  const [row] = await getSql()`
    select v.id, c.phone, c.wa_identity
    from customer_portal_member m
    join contact c on c.organization_id=m.organization_id and c.id=m.contact_id and c.archived_at is null
    join academy_goal g on g.organization_id=m.organization_id and g.member_id=m.id
    join academy_rules r on r.organization_id=m.organization_id
    join conversation v on v.organization_id=c.organization_id and v.contact_id=c.id
    where m.organization_id=${member.org} and m.id=${member.id} and m.active and m.contact_id=${member.contactId}
      and r.user_id=${ownerId} and r.changed_at=${changed}::timestamptz
      and r.reminders and r.reminder_channel='whatsapp' and g.whatsapp and not g.muted
      and v.channel='whatsapp' and not v.is_test and v.last_inbound_at>now()-interval '24 hours'
    order by v.last_inbound_at desc limit 1`;
  const phone = row?.phone?.replace(/\D/g, "");
  if (!phone || !row || isUazGroup(row.wa_identity ?? "")) return null;
  return { conversationId: String(row.id), expectedPhone: String(phone) };
}

export async function academyTick() {
  const db = getSql();
  const candidates = await db<
    (PortalMember & {
      userId: string;
      ownerRole: string;
      course: string;
      event: string;
      changed: string;
      channel: "email" | "whatsapp";
    })[]
  >`
 select m.id,m.organization_id org,m.contact_id "contactId",m.role,m.email,p.name,r.user_id "userId",staff.role "ownerRole",c.id course,
 r.changed_at::text changed,r.reminder_channel channel,
 case when e.event in ('start','resume')
      then e.event||':'||extract(epoch from coalesce(a.last_at,g.since))::text||':'||n.attempts::text
      else e.event end as event
 from academy_rules r
 join member staff on staff.organization_id=r.organization_id and staff.user_id=r.user_id
 join settings_module sm on sm.organization_id=r.organization_id and sm.module='academy'
 join settings_module sp on sp.organization_id=r.organization_id and sp.module='customer_portal'
 join customer_portal_member m on m.organization_id=r.organization_id and m.active
 join contact p on p.organization_id=m.organization_id and p.id=m.contact_id and p.archived_at is null
 left join academy_goal pref on pref.organization_id=m.organization_id and pref.member_id=m.id
 join academy_course c on c.organization_id=m.organization_id and c.data->>'published'='true'
 left join lateral (select max(updated_at) last_at,count(*) filter(where done) completed from academy_progress where organization_id=m.organization_id and member_id=m.id and course_id=c.id and lesson_id::text in (select l->>'id' from jsonb_array_elements(c.data->'lessons') l)) a on true
 left join lateral (select min(greatest(g.created_at,g.starts_at)) since from academy_grant g where g.organization_id=m.organization_id and g.course_id=c.id and g.member_id=m.id and (g.ends_at is null or g.ends_at>now())) g on true
 cross join lateral (values
 ('support',r.support and exists(select 1 from academy_attempt x where x.organization_id=m.organization_id and x.member_id=m.id and x.course_id=c.id and x.revision::text=c.data->'exam'->>'revision' having count(*)>=2 and not bool_or(passed))),
 ('news:'||c.lesson_added_at::text,r.news and c.lesson_added_at>r.changed_at and c.lesson_added_at>coalesce(g.since,a.last_at) and (a.last_at is null or a.last_at<c.lesson_added_at)),
 ('start',r.reminders and a.last_at is null and g.since<=now()-r.start_days*interval '1 day'),
 ('resume',r.reminders and a.last_at<=now()-r.idle_days*interval '1 day' and a.completed<jsonb_array_length(c.data->'lessons'))
 ) e(event,eligible)
 left join lateral (
   select count(*) attempts,max(h.created_at) last_notice from academy_notice h
   where h.organization_id=m.organization_id and h.member_id=m.id and h.course_id=c.id
     and case when e.event in ('start','resume')
       then split_part(h.event,':',1)=e.event and h.created_at>=coalesce(a.last_at,g.since)
       else h.event=e.event end
 ) n on true
 where (r.reminders or r.support or r.news) and e.eligible
   and (e.event='support' or not coalesce(pref.muted,false))
   and case when e.event in ('start','resume') then
     n.attempts<r.reminder_limit and (n.last_notice is null or n.last_notice<=now()-r.reminder_interval*interval '1 day')
     and (r.reminder_channel='email' or pref.whatsapp)
     else n.attempts=0 end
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
    const reminder = event.startsWith("start:") || event.startsWith("resume:");
    const whatsapp = reminder && m.channel === "whatsapp";
    if (whatsapp && !canUseModule(actor, "inbox", true)) continue;
    const target = whatsapp ? await whatsappTarget(m, userId, m.changed) : null;
    if (whatsapp && !target) continue;
    const allowed = (await studentData(m)).courses.find(
      (c) => c.id === course && c.accessible,
    );
    if (!allowed) continue;
    // A unique event per inactivity period and attempt protects concurrent workers.
    const claim = await db`
      insert into academy_notice(organization_id,member_id,course_id,event)
      select r.organization_id,u.id,c.id,${event}
      from academy_rules r
      join customer_portal_member u on u.organization_id=r.organization_id and u.id=${m.id} and u.active
      join contact p on p.organization_id=u.organization_id and p.id=u.contact_id and p.archived_at is null
      join academy_course c on c.organization_id=r.organization_id and c.id=${course} and c.data->>'published'='true'
      left join academy_goal pref on pref.organization_id=u.organization_id and pref.member_id=u.id
      where r.organization_id=${org} and r.user_id=${userId} and r.changed_at=${m.changed}::timestamptz
        and u.email=${m.email} and u.contact_id=${m.contactId}
        and case when ${event}='support' then r.support
                 when coalesce(pref.muted,false) then false
                 when ${event} like 'news:%' then r.news
                 else r.reminders and (r.reminder_channel='email' or pref.whatsapp)
                   and not exists (
                     select 1 from academy_progress latest where latest.organization_id=u.organization_id
                     and latest.member_id=u.id and latest.course_id=c.id
                     and latest.updated_at>now() - r.idle_days*interval '1 day'
                   ) end
      on conflict do nothing returning event`;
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
      } else if (target) {
        const { sendText } = await import("@/server/inbox/send");
        await sendText({
          organizationId: org, ...target, automated: true,
          text: (event.startsWith("start:") ? "Seu treinamento já está disponível." : "Que tal retomar seu treinamento?") +
            " Entre no portal para ver a próxima aula e ajustar os lembretes.\n" +
            portalUrl("?guia=cursos&curso=" + course),
          beforeSend: async () => {
            const fresh = await whatsappTarget(m, userId, m.changed);
            if (fresh?.conversationId !== target.conversationId || fresh.expectedPhone !== target.expectedPhone)
              throw new Error("Conversa ou autorização indisponível.");
          },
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
