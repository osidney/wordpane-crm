import { proposalNotices } from "@/server/proposals/activity";
import { proposalsEnabled } from "@/server/proposals/access";
import { financeNotices, dismissFinance } from "@/server/ai/finance";
import { dismissIncident, incidentNotices } from "@/server/ai/supervisor-alerts";
import { funnelNotices, canReviewForms } from "@/server/funnels/notices";
import { followupEnabled } from "@/server/followup/access";
import { nativeVisibility } from "@/server/access/scope";
import { markMentionSeen, unreadMentions } from "@/server/mentions";
import { mismoOrigen } from "@/server/oauth/puerta";
import { canUseModule } from "@/lib/auth/crm-access";
import { contactScope, taskVisibility } from "@/server/access/scope";
import { readableLead } from "@/server/access/authorize";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { parseBody, withAuth } from "@/lib/api";
import { tasksEnabled } from "@/server/tasks/access";
import { getDb, getSql, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";

const { lead, member, contact } = schema;
function assignedMember(org: string, user: string) {
  return getDb().select({ id: member.id }).from(member)
    .where(scoped(member.organizationId, org, eq(member.userId, user)));
}

export const GET = withAuth(async session => {
  const pg = getSql();
  const lead = schema.leadOpenAction;
  const reminders = canUseModule(session, "pipeline") ? await getDb()
    .select({ id: lead.id, leadId: lead.leadId, version: lead.nextVersion, action: lead.nextAction, due: lead.nextDue, contact: contact.name })
    .from(lead).innerJoin(contact, and(eq(contact.id, lead.contactId), eq(contact.organizationId, lead.organizationId)))
    .where(scoped(lead.organizationId, session.organizationId,
      contactScope(session),
      eq(lead.nextOwner, assignedMember(session.organizationId, session.userId)),
      sql`${lead.reminderSeenVersion} is distinct from ${lead.nextVersion}`,
      sql`${lead.nextDue} > (now() at time zone 'UTC')`,
      sql`${lead.nextDue} <= (now() at time zone 'UTC') + ${lead.reminderMinutes} * interval '1 minute'`
    )).orderBy(asc(lead.nextDue)).limit(10) : [];
  const enabled = canUseModule(session, "tasks") && await tasksEnabled(session.organizationId);
  const tasks = enabled ? await pg
    `select t.id, t.revision version,
       (select min(offset_minutes) from unnest(array_append(t.reminders,t.reminder_minutes)) offset_minutes where t.due_at-offset_minutes*interval '1 minute'<=now()) as "taskReminder",
       t.title action, t.due_at due, case when t.parent_id is null then 'Tarefa' else 'Subtarefa' end contact, 'task' kind
     from crm_task t join member m on m.organization_id=t.organization_id
       and (m.id=t.assignee_id or t.coassignee_ids @> array[m.id])
     left join crm_task_coassignee_reminder seen on seen.task_id=t.id and seen.member_id=m.id
     where t.organization_id=${session.organizationId} and m.user_id=${session.userId} and t.status='open' ${taskVisibility(pg, session)}
       and exists(select from unnest(array_append(t.reminders,t.reminder_minutes)) r where t.due_at-r*interval '1 minute'<=now()
      and t.due_at-r*interval '1 minute'>coalesce(case when m.id=t.assignee_id then t.reminder_seen_at else seen.seen_at end,'-infinity'::timestamptz))
     order by t.due_at limit 10` : [];
  const mentions = enabled ? await pg`select c.id, t.id as "taskId",1 as version,
    t.title as contact, coalesce(u.name,'Uma pessoa da equipe') || ' mencionou você' as action,
    c.created_at as due, 'mention' as kind from crm_task_mention n
    join member m on m.id=n.member_id join crm_task_comment c on c.id=n.comment_id
    join crm_task t on t.id=c.task_id and t.organization_id=m.organization_id
    left join member author on author.id=c.author_id and author.organization_id=t.organization_id
    left join "user" u on u.id=author.user_id
    where m.organization_id=${session.organizationId} and m.user_id=${session.userId}
    and (m.id=t.creator_id or m.id=t.assignee_id or m.id=any(t.coassignee_ids) or m.id=any(t.participant_ids))
    and n.seen_at is null ${taskVisibility(pg, session)} order by c.created_at limit 30` : [];
  const otherMentions = await unreadMentions(session);
  const followups=canUseModule(session,"inbox") && await followupEnabled(session.organizationId) ? await pg`
    select f.id,f.conversation_id as "conversationId",f.step version,f.title action,ct.name contact,f.due_at due,'followup' kind,'/follow-up?guia=fila' href
    from followup_run f join conversation c on c.organization_id=f.organization_id and c.id=f.conversation_id
    join contact ct on ct.organization_id=c.organization_id and ct.id=c.contact_id
    join member m on m.organization_id=f.organization_id and m.id=f.owner_id
    where f.organization_id=${session.organizationId} and m.user_id=${session.userId} and f.seen_step<>f.step
      and f.state in ('action','review','uncertain') ${nativeVisibility(pg,session,"c")} order by f.due_at limit 10` : [];
  const items = [...reminders,...tasks,...mentions,...otherMentions,...followups].sort((a,b)=>new Date(a.due ?? 0).getTime()-new Date(b.due ?? 0).getTime());
  return Response.json([...(await proposalNotices(session)), ...(await financeNotices(session)), ...(await incidentNotices(session)), ...(await funnelNotices(session)), ...items], { headers: { "Cache-Control": "private, no-store" } });
});

export const PATCH = withAuth(async (session, request: Request) => {
  const parsed = await parseBody(request, z.object({ leadId:z.string().optional(), kind:z.enum(["task","mention","crmMention","followup","entry","review","incident","finance","proposal"]).optional(), id: z.string(), version: z.number().int().nonnegative() }));
  if (!parsed.ok) return parsed.response;
  const { id, version } = parsed.data;
  if (parsed.data.kind === "proposal") {
    if (!mismoOrigen(request) || !canUseModule(session,"proposals") || !z.uuid().safeParse(id).success ||
        ![1,2,4].includes(version) || !await proposalsEnabled(session.organizationId))
      return new Response(null,{status:404});
    await getSql()`update crm_proposal set notice_seen=notice_seen | ${version}::int
      where id=${id} and organization_id=${session.organizationId} and created_by=${session.userId}`;
    return new Response(null,{status:204});
  }
  if (parsed.data.kind === "finance") {
    if (!mismoOrigen(request)) return new Response(null,{status:403});
    await dismissFinance(session,id);
    return new Response(null,{status:204});
  }
  if (parsed.data.kind === "incident") {
    if (!mismoOrigen(request)) return new Response(null,{status:403});
    await dismissIncident(session,id);
    return new Response(null,{status:204});
  }
  if (parsed.data.kind === "entry" || parsed.data.kind === "review") {
    const review = parsed.data.kind === "review";
    if (!mismoOrigen(request) || !z.uuid().safeParse(id).success ||
      !(review ? canReviewForms(session) : canUseModule(session,"pipeline")))
      return new Response(null,{status:404});
    await getSql()`update funnel_notice n set seen_by=array_append(n.seen_by,m.id)
      from member m where m.organization_id=n.organization_id and m.user_id=${session.userId}
      and n.organization_id=${session.organizationId} and n.id=${id}
      and (n.lead_id is null)=${review} and not(m.id=any(n.seen_by))`;
    return new Response(null,{status:204});
  }
  if (parsed.data.kind === "followup") {
    if (!mismoOrigen(request) || !canUseModule(session,"inbox") || !z.uuid().safeParse(id).success ||
      !await followupEnabled(session.organizationId)) return new Response(null,{status:404});
    const db=getSql();
    await db`update followup_run f set seen_step=f.step from member m,conversation c where f.organization_id=${session.organizationId}
      and f.id=${id} and f.step=${version} and m.organization_id=f.organization_id and m.id=f.owner_id
      and m.user_id=${session.userId} and c.organization_id=f.organization_id and c.id=f.conversation_id
      ${nativeVisibility(db,session,"c")}`;
    return new Response(null,{status:204});
  }
  if (parsed.data.kind === "crmMention") {
    if (!mismoOrigen(request)) return new Response(null,{status:403});
    if (!z.uuid().safeParse(id).success) return new Response(null,{status:404});
    await markMentionSeen(session,id);
    return new Response(null,{status:204});
  }
  if (parsed.data.kind && !canUseModule(session, "tasks")) return new Response(null, { status: 404 });
  if (parsed.data.kind === "mention") {
    if (!z.uuid().safeParse(id).success || !await tasksEnabled(session.organizationId)) return new Response(null,{status:404});
    await getSql()`update crm_task_mention n set seen_at=now() from member m where m.id=n.member_id
      and m.organization_id=${session.organizationId} and m.user_id=${session.userId} and n.comment_id=${id} and n.seen_at is null`;
    return new Response(null,{status:204});
  }
  if (parsed.data.kind === "task") {
    if (!z.string().uuid().safeParse(id).success || !await tasksEnabled(session.organizationId)) return new Response(null,{status:404});
    const pg = getSql();
    await pg`with selected as (
      select t.id, m.id member_id, (m.id=t.assignee_id) as primary_assignee
      from crm_task t join member m on m.organization_id=t.organization_id
        and (m.id=t.assignee_id or t.coassignee_ids @> array[m.id])
      where t.organization_id=${session.organizationId} and m.user_id=${session.userId} and t.id=${id}
        and t.revision=${version} and t.status='open'
        and exists(select from unnest(array_append(t.reminders,t.reminder_minutes)) r where t.due_at-r*interval '1 minute'<=now())
        ${taskVisibility(pg, session)} for update of t
    ), primary_seen as (
      update crm_task t set reminder_seen_at=now() from selected s
      where t.organization_id=${session.organizationId} and t.id=s.id and s.primary_assignee
    )
    insert into crm_task_coassignee_reminder (task_id,member_id)
    select id,member_id from selected where primary_assignee is not true
    on conflict(task_id,member_id) do update set seen_at=now()`;
    return new Response(null,{status:204});
  }
  const leadId = parsed.data.leadId ?? id;
  if (!canUseModule(session, "pipeline") || !await readableLead(session, leadId)) return new Response(null, { status: 404 });
  if (leadId !== id) {
    const pending = schema.leadPendingAction;
    await getDb().transaction(async tx => {
      const [current] = await tx.select({id:lead.id}).from(lead)
        .where(scoped(lead.organizationId, session.organizationId, eq(lead.id,leadId), eq(lead.nextVersion,version))).for("update");
      if (current) await tx.update(pending).set({seen:true})
        .where(scoped(pending.organizationId, session.organizationId, eq(pending.leadId,leadId),
          eq(pending.id,id), eq(pending.owner,assignedMember(session.organizationId,session.userId))));
    });
    return new Response(null,{status:204});
  }
  await getDb().update(lead).set({ reminderSeenVersion: version })
    .where(scoped(lead.organizationId, session.organizationId, eq(lead.id, id), eq(lead.nextVersion, version),
      eq(lead.nextOwner, assignedMember(session.organizationId, session.userId))));
  return new Response(null, { status: 204 });
});
