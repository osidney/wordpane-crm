import type { TransactionSql } from "postgres";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { readCrmAccess } from "@/server/access/scope";
import { dayIsoInTz as dayInSeries } from "@/lib/time/slots";
import { occurrenceDates, type TaskRecurrence } from "@/lib/time/task-recurrence";
import { TaskError, type TaskRow } from "./model";

type Template = Pick<TaskRow, "title" | "description" | "descriptionHtml" | "assigneeId" |
  "coassigneeIds" | "participantIds" | "reminderMinutes" | "priority" | "tags" | "estimateMinutes" | "reminders" | "startAt" | "dueAt" | "links" | "listId">;

type SeriesRow = TaskRecurrence & {
  id: string;
  organizationId: string;
  timezone: string;
  anchorDue: Date | string;
  nextIndex: number;
  creatorId: string;
  userId: string;
  role: "owner" | "admin" | "member";
  template: Template;
  revision: number;
  active: boolean;
};

function snapshot(task: Template): Template {
  const { title, description, descriptionHtml, assigneeId, coassigneeIds, participantIds, priority,tags,estimateMinutes,reminders,startAt,dueAt, reminderMinutes, links, listId } = task;
  return { title, description, descriptionHtml, assigneeId, coassigneeIds, participantIds, priority,tags,estimateMinutes,reminders,startAt,dueAt, reminderMinutes, links, listId };
}

function firstUpcoming(anchor: Date, index: number, rule: TaskRecurrence, timezone: string, now = new Date()) {
  const current = dayInSeries(now, timezone);
  const base = dayInSeries(anchor, timezone);
  const daysElapsed = Math.floor((Date.parse(current) - Date.parse(base)) / 86_400_000);
  const monthsElapsed = (Number(current.slice(0, 4)) - Number(base.slice(0, 4))) * 12 +
    Number(current.slice(5, 7)) - Number(base.slice(5, 7));
  const estimate = Math.floor((rule.frequency === "days" ? daysElapsed : monthsElapsed) / rule.interval);
  if(rule.weekdays?.length){
    let next=Math.max(index,Math.floor(daysElapsed/7)*new Set(rule.weekdays).size);
    while(occurrenceDates(anchor,next,rule,timezone).due<now)next++;
    return next;
  }
  const next = Math.max(index, estimate);
  return occurrenceDates(anchor, next, rule, timezone).due < now ? next + 1 : next;
}

export async function createSeries(tx: TransactionSql, org: string, member: string, task: TaskRow,
  rule: TaskRecurrence, timezone: string) {
  if (!task.dueAt || task.parentId) throw new TaskError(422, "Defina um prazo para a tarefa principal antes de configurar a recorrência.");
  const anchor = new Date(task.dueAt);
  const index = firstUpcoming(anchor, 1, rule, timezone);
  const next = occurrenceDates(anchor, index, rule, timezone);
  await tx`insert into crm_task_series(organization_id,id,creator_id,template,frequency,interval_count,lead_days,timezone,anchor_due,next_index,next_create,weekdays)
    values(${org},${task.id},${member},${JSON.stringify(snapshot(task))}::text::jsonb,${rule.frequency},${rule.interval},${rule.leadDays},${timezone},${anchor.toISOString()},${index},${next.create.toISOString()},${tx.array(rule.weekdays??[])}::int[])`;
  await tx`update crm_task set series_id=${task.id},series_due_at=${anchor.toISOString()} where organization_id=${org} and id=${task.id}`;
}

export async function updateSeries(tx: TransactionSql, org: string, member: string, task: TaskRow,
  input: TaskRecurrence & { active: boolean; copySettings: boolean; revision: number }) {
  const [series] = await tx<SeriesRow[]>`select creator_id as "creatorId",revision,active,weekdays,frequency,interval_count as interval,
    lead_days as "leadDays",anchor_due as "anchorDue",next_index as "nextIndex",timezone
    from crm_task_series where organization_id=${org} and id=${task.seriesId ?? null} for update`;
  if (!series || series.creatorId !== member) throw new TaskError(403, "Somente quem criou a recorrência pode alterar a série.");
  if (series.revision !== input.revision) throw new TaskError(409, "A série foi alterada. Atualize a tarefa antes de editar a recorrência.");
  const sameSchedule = series.frequency === input.frequency && series.interval === input.interval&&JSON.stringify(series.weekdays)===JSON.stringify(input.weekdays??[]);
  const savedAnchor = new Date(series.anchorDue);
  const anchor = sameSchedule ? savedAnchor : occurrenceDates(savedAnchor, series.nextIndex - 1, series, series.timezone).due;
  const candidate = sameSchedule ? series.nextIndex : 1;
  const index = input.active && (!series.active || !sameSchedule)
    ? firstUpcoming(anchor, candidate, input, series.timezone) : candidate;
  const next = occurrenceDates(anchor, index, input, series.timezone);
  await tx`update crm_task_series set weekdays=${tx.array(input.weekdays??[])}::int[],template=case when ${input.copySettings} then ${JSON.stringify(snapshot(task))}::text::jsonb else template end,frequency=${input.frequency},
    interval_count=${input.interval},lead_days=${input.leadDays},anchor_due=${anchor.toISOString()},next_index=${index},next_create=${next.create.toISOString()},
    active=${input.active},revision=revision+1 where organization_id=${org} and id=${task.seriesId ?? null}`;
}

export async function generateTaskOccurrences(now = new Date(), limit = 50) {
  const pool = getSql();
  let created = 0;
  for (let attempt = 0; attempt < limit; attempt++) {
    const result = await pool.begin(async tx => {
      const [series] = await tx<SeriesRow[]>`select s.id,s.organization_id as "organizationId",s.creator_id as "creatorId",
        m.user_id as "userId",m.role,s.template,s.weekdays,s.frequency,s.interval_count as interval,s.lead_days as "leadDays",
        s.timezone,s.anchor_due as "anchorDue",s.next_index as "nextIndex"
        from crm_task_series s join member m on m.organization_id=s.organization_id and m.id=s.creator_id
        join settings_module enabled on enabled.organization_id=s.organization_id and enabled.module='tasks'
        where s.active and s.next_create<=${now.toISOString()} order by s.next_create,s.id limit 1 for update of s skip locked`;
      if (!series) return null;
      const org = series.organizationId;
      const access = await readCrmAccess(org, series.userId);
      if (!canUseModule({ role: series.role, access }, "tasks", true)) {
        await tx`update crm_task_series set active=false,revision=revision+1 where organization_id=${org} and id=${series.id}`;
        return false;
      }
      const task = series.template;
      const team = await tx<{ id: string }[]>`select id from member where organization_id=${org} and id=any(${tx.array(
        [series.creatorId, task.assigneeId, ...task.coassigneeIds, ...task.participantIds].filter((id): id is string => !!id),
      )}::text[]) for key share`;
      const valid = new Set(team.map(member => member.id));
      if (!valid.has(series.creatorId)) return false;
      const assignee = task.assigneeId && valid.has(task.assigneeId) ? task.assigneeId : series.creatorId;
      const additional = task.coassigneeIds.filter(id => valid.has(id) && id !== assignee);
      const participants = task.participantIds.filter(id => valid.has(id) && id !== assignee && !additional.includes(id));
      const anchor = new Date(series.anchorDue);
      const dates = occurrenceDates(anchor, series.nextIndex, series, series.timezone);
      const start=task.startAt&&task.dueAt?new Date(dates.due.getTime()-(Date.parse(task.dueAt)-Date.parse(task.startAt))).toISOString():null;
      const [occurrence] = await tx<{ id: string }[]>`insert into crm_task (organization_id, creator_id, assignee_id,
        coassignee_ids, participant_ids, title, description, description_html, due_at, reminder_minutes,
        links, request_id, request_hash, series_id, series_due_at,priority,tags,estimate_minutes,reminders,start_at)
        values (${org},${series.creatorId},${assignee},${tx.array(additional)},${tx.array(participants)},${task.title},
          ${task.description},${task.descriptionHtml ?? null},${dates.due.toISOString()},${task.reminderMinutes},${JSON.stringify(task.links)}::text::jsonb,
          gen_random_uuid(),'recurrence',${series.id},${dates.due.toISOString()},${task.priority??0},${JSON.stringify(task.tags??[])}::text::jsonb,${task.estimateMinutes??null},${tx.array(task.reminders??[])}::int[],${start})
        on conflict (organization_id,series_id,series_due_at) where series_id is not null do nothing returning id`;
      if (occurrence && task.listId) {
        await tx`insert into crm_task_list_item (organization_id,member_id,task_id,list_id)
          select organization_id,member_id,${occurrence.id},id from crm_task_list
          where organization_id=${org} and member_id=${series.creatorId} and id=${task.listId}
          on conflict do nothing`;
      }
      const next = occurrenceDates(anchor, series.nextIndex + 1, series, series.timezone);
      await tx`update crm_task_series set next_index=next_index+1,next_create=${next.create.toISOString()} where organization_id=${org} and id=${series.id}`;
      return !!occurrence;
    });
    if (result === null) break;
    if (result) created++;
  }
  return created;
}
