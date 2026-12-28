import { taskDealNames } from "./task-deals";
import { taskVisibility } from "@/server/access/scope";
import { createHash, randomUUID } from "node:crypto";
import type { ISql, TransactionSql } from "postgres";
import { getSql } from "@/lib/db";
import type { TaskFile } from "./attachments";
import { sanitizeTaskRichText } from "./rich-text";
import { personalListJoin, writeTaskList } from "./lists";
import { teamDirectory } from "@/server/team/directory";
import { validateTaskLinks, resolveTaskLinks } from "./sources";
import {
  TaskError,
  type CreateInput,
  type PatchInput,
  type TaskRow,
  type Scope,
  type TaskLink,
} from "./model";
import { getSettings } from "@/server/agenda/settings";
import { createSeries, updateSeries } from "./recurrence";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
type FileMetadata = {
  id: string;
  commentId: string | null;
  name: string;
  mime: string;
  size: number;
  uploadedBy: string | null;
  createdAt: Date;
};
type Context = Pick<SessionContext, "organizationId" | "userId"> & Partial<SessionContext>;
const viewerOf = (ctx: Context) => ctx.role ? { ...ctx, role: ctx.role } : undefined;
const fields = (
  sql: ISql,
) => sql`t.id,t.parent_id as "parentId",t.title,t.description,t.description_html as "descriptionHtml",t.creator_id as "creatorId",t.assignee_id as "assigneeId",
  t.participant_ids as "participantIds",t.coassignee_ids as "coassigneeIds",t.series_id as "seriesId",t.due_at as "dueAt",t.reminder_minutes as "reminderMinutes",
  t.priority,t.favorite,t.pinned,t.tags,t.start_at as "startAt",t.estimate_minutes as "estimateMinutes",t.dependency_ids as "dependencyIds",t.reminders,
  t.spent_seconds as "spentSeconds", t.timer_started_at as "timerStartedAt", t.timer_limit as "timerLimit",
  exists(select from crm_task pred where pred.organization_id=t.organization_id and pred.id=any(t.dependency_ids) and pred.status='open') as blocked,
  (select count(*)::int from crm_task_comment where task_id=t.id) as "commentCount",
  (select count(*)::int from crm_task_attachment where task_id=t.id) as "attachmentCount",
  t.status,t.links,t.revision,t.created_at as "createdAt",t.updated_at as "updatedAt",t.completed_at as "completedAt"`;
async function memberId(sql: ISql, ctx: Context) {
  const [member] =
    await sql`select id from member where organization_id=${ctx.organizationId} and user_id=${ctx.userId}`;
  if (!member) throw new TaskError(403, "Você não está na equipe.");
  return String(member.id);
}
const directlyVisible = (sql: ISql, member: string, alias: "t" | "parent") => {
  const task = sql(alias);
  return sql`(${task}.creator_id=${member} or ${task}.assignee_id=${member}
    or ${task}.coassignee_ids @> array[${member}::text] or ${task}.participant_ids @> array[${member}::text])`;
};
const visible = (sql: ISql, member: string) =>
  sql`(${directlyVisible(sql, member, "t")}
    or exists(select 1 from crm_task parent where parent.id=t.parent_id and parent.organization_id=t.organization_id
      and ${directlyVisible(sql, member, "parent")}))`;
async function parentForMember(sql: ISql, org: string, id: string | null, member: string) {
  if (!id) return null;
  const [parent] = await sql<{id:string;title:string;canManage:boolean}[]>`
    select id,title,coalesce(creator_id=${member} or assignee_id=${member} or coassignee_ids @> array[${member}::text],false) as "canManage"
    from crm_task where id=${id} and organization_id=${org}
      and (creator_id=${member} or assignee_id=${member} or coassignee_ids @> array[${member}::text] or participant_ids @> array[${member}::text])`;
  return parent ?? null;
}
async function canManageTask(sql: ISql, org: string, member: string, task: TaskRow) {
  return member === task.creatorId || member === task.assigneeId || task.coassigneeIds.includes(member) ||
    !!(await parentForMember(sql, org, task.parentId, member))?.canManage;
}
async function accessible(
  sql: ISql,
  ctx: Context,
  member: string,
  id: string,
  lock: "read" | "share" | "update" = "read",
) {
  const [task] = await sql<
    TaskRow[]
  >`select ${fields(sql)},personal_list.id as "listId",personal_list.name as "listName" from crm_task t ${personalListJoin(sql, member)} where t.organization_id=${ctx.organizationId} and t.id=${id} and ${visible(sql, member)} ${taskVisibility(sql, viewerOf(ctx))}
 ${lock === "update" ? sql`for update of t` : lock === "share" ? sql`for share of t` : sql``}`;
  if (!task) throw new TaskError(404, "Tarefa não encontrada.");
  return task;
}
function uniqueLinks(links: TaskLink[]) {
  return [
    ...new Map(
      links.map((v) => [v.kind + "\u0000" + v.id, { kind: v.kind, id: v.id }]),
    ).values(),
  ];
}
async function validateMembers(tx: TransactionSql, org: string, ids: string[]) {
  const unique = [...new Set(ids)];
  const rows =
    await tx`select id from member where organization_id=${org} and id=any(${tx.array(unique)}::text[]) for key share`;
  if (rows.length !== unique.length)
    throw new TaskError(422, "Escolha pessoas da equipe atual.");
}
function checkReminder(due: Date | string | null, minutes: number | null) {
  if (!due && minutes !== null)
    throw new TaskError(422, "Defina o prazo para usar um lembrete.");
}
export async function listTasks(ctx: Context, scope: Scope = "mine", { includeParent = false } = {}) {
  const sql = getSql();
  const team = await teamDirectory(ctx.organizationId, ctx.userId);
  if (!team.current) throw new TaskError(403, "Você não está na equipe.");
  const member = team.current;
  const filter =
    scope === "shared"
      ? sql`t.participant_ids @> array[${member}::text]`
      : scope === "delegated"
        ? sql`t.creator_id=${member} and (t.assignee_id is distinct from ${member} or cardinality(t.coassignee_ids)>0)`
        : visible(sql, member);
  const viewer = viewerOf(ctx);
  const parentField = includeParent
    ? sql`,(select parent.title from crm_task parent
        where parent.id=t.parent_id and parent.organization_id=t.organization_id
          and ${directlyVisible(sql, member, "parent")} ${taskVisibility(sql, viewer, "parent")}) as "parentTitle"`
    : sql``;
  const items = await sql<(TaskRow & { parentTitle?: string | null; dealNames?: string | null })[]>
    `select ${fields(sql)},personal_list.id as "listId",personal_list.name as "listName"${parentField},${taskDealNames(sql,viewer)} as "dealNames"
 from crm_task t ${personalListJoin(sql, member)} where t.organization_id=${ctx.organizationId} and ${filter} ${taskVisibility(sql, viewer)}
 order by t.status='done',t.due_at asc nulls last,t.updated_at desc,t.id`;
  return { items, team };
}
function options(input:CreateInput|PatchInput,due:string|null,prior?:TaskRow){
  const start=input.startAt===undefined ? prior?.startAt??null : input.startAt;
  if(start&&due&&new Date(start)>new Date(due))throw new TaskError(422,"O início deve ser anterior ao prazo.");
  if(input.reminders?.length&&!due)throw new TaskError(422,"Defina um prazo para os lembretes.");
  const reminders=due?[...new Set(input.reminders??prior?.reminders??[])].sort((a,b)=>b-a):[];
  return {
    priority:input.priority??prior?.priority??0,
    favorite:input.favorite??prior?.favorite??false,pinned:input.pinned??prior?.pinned??false,
    tags:input.tags??prior?.tags??[],start:start?new Date(start).toISOString():null,
    estimate:input.estimateMinutes===undefined?prior?.estimateMinutes??null:input.estimateMinutes,
    deps:[...new Set(input.dependencyIds??prior?.dependencyIds??[])],reminders,
  };
}

async function validateDependencies(tx:TransactionSql,ctx:Context,me:string,deps:string[],id?:string,parent?:string|null){
 if(!deps.length)return;
 const org=ctx.organizationId;
 await tx`select pg_advisory_xact_lock(hashtextextended(${org},186))`;
 const rows=await tx`select t.id from crm_task t where t.organization_id=${org} and t.id=any(${tx.array(deps)}::uuid[]) and ${visible(tx,me)} ${taskVisibility(tx,viewerOf(ctx))} for key share of t`;
 if(rows.length!==deps.length)throw new TaskError(422,"Uma dependência não existe ou não está disponível.");
 if(!id&&!parent)return;
 const [cycle]=await tx`with recursive ancestry(id) as (
 select unnest(${tx.array(deps)}::uuid[])
 union
 select child.id from ancestry a join crm_task t on t.id=a.id and t.organization_id=${org}
 join crm_task child on child.organization_id=t.organization_id and (child.id=any(t.dependency_ids) or child.parent_id=t.id)
 ) select 1 from ancestry where id=${id??null}::uuid or id=${parent??null}::uuid limit 1`;
 if(cycle)throw new TaskError(409,"Esta escolha criaria uma dependência circular.");
}
export async function createTask(ctx: Context, input: CreateInput, files: TaskFile[] = []) {
  const links = uniqueLinks(input.links ?? []);
  if (links.length)
    await validateTaskLinks(ctx.organizationId, links, ctx.userId, viewerOf(ctx));
  const timezone = input.recurrence ? (await getSettings(ctx.organizationId)).timezone : null;
  return getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx);
    const assignee = input.assigneeId ?? me,
      coassignees = [...new Set(input.coassigneeIds ?? [])].filter(id => id !== assignee).sort(),
      participants = [...new Set(input.participantIds ?? [])].sort();
    const due = input.dueAt ? new Date(input.dueAt) : null,
      minutes = input.reminderMinutes ?? null;
    checkReminder(due, minutes);
    const extra=options(input,due?.toISOString()??null);
    const requestId = input.requestId ?? randomUUID();
    const descriptionHtml = input.description ? sanitizeTaskRichText(input.descriptionHtml) : null;
    const hash = createHash("sha256")
      .update(
        JSON.stringify([
          input.title,
          input.description ?? "",
          assignee,
          participants,
          links,
          due,
          minutes,
          ...(input.parentId ? [{parentId: input.parentId}] : []),
          ...(input.listId ? [input.listId] : []),
          ...(descriptionHtml ? [{ descriptionHtml }] : []),
          ...(coassignees.length ? [{ coassignees }] : []),
          ...([input.priority,input.startAt,input.estimateMinutes,input.tags,input.dependencyIds,input.pinned,input.favorite,input.reminders].some(x=>x!==undefined)?[extra]:[]),
          ...(input.recurrence ? [input.recurrence] : []),
          ...(files.length ? [{ files: files.map(file => ({
            name: file.name, sha256: createHash("sha256").update(file.content).digest("hex"),
          })) }] : []),
        ]),
      )
      .digest("hex");
    await tx`select pg_advisory_xact_lock(hashtextextended(${ctx.organizationId + ":" + me + ":" + requestId},72))`;
    const [existing] =
      await tx`select id,request_hash from crm_task where organization_id=${ctx.organizationId} and creator_id=${me} and request_id=${requestId}`;
    if (existing) {
      if (existing.request_hash !== hash)
        throw new TaskError(
          409,
          "A identificação da solicitação já foi usada para outra tarefa.",
        );
      return accessible(tx, ctx, me, existing.id);
    }
    await tx`select set_config('crm.task_author',${me},true)`;
    await validateDependencies(tx,ctx,me,extra.deps,undefined,input.parentId);
    if (input.parentId) {
      const parent = await accessible(tx, ctx, me, input.parentId, "update");
      if (parent.creatorId !== me && parent.assigneeId !== me && !parent.coassigneeIds.includes(me))
        throw new TaskError(403, "Somente quem criou a tarefa ou é responsável pode adicionar subtarefas.");
      if (parent.parentId) throw new TaskError(422, "Escolha uma tarefa principal.");
      if (parent.status === "done") throw new TaskError(409, "Reabra a tarefa principal para adicionar subtarefas.");
    }
    await validateMembers(tx, ctx.organizationId, [assignee, ...coassignees, ...participants]);
    const [task] = await tx<
      TaskRow[]
    >`insert into crm_task as t (organization_id,parent_id,creator_id,assignee_id,coassignee_ids,participant_ids,title,description,description_html,due_at,reminder_minutes,links,request_id,request_hash,priority,tags,start_at,estimate_minutes,pinned,favorite,dependency_ids,reminders)
    values(${ctx.organizationId},${input.parentId ?? null},${me},${assignee},${tx.array(coassignees)},${tx.array(participants)},${input.title},${input.description ?? ""},${descriptionHtml},${due?.toISOString() ?? null},${minutes},${JSON.stringify(links)}::text::jsonb,${requestId},${hash},${extra.priority},${JSON.stringify(extra.tags)}::text::jsonb,${extra.start},${extra.estimate},${extra.pinned},${extra.favorite},${tx.array(extra.deps)}::uuid[],${tx.array(extra.reminders)}::int[])
    returning ${fields(tx)}`;
    await saveFiles(tx, task!.id, me, files);
    if (input.listId) await writeTaskList(tx, ctx.organizationId, me, task!.id, input.listId);
    if (input.recurrence && timezone)
      await createSeries(tx, ctx.organizationId, me, { ...task!, listId: input.listId }, input.recurrence, timezone);
    return accessible(tx, ctx, me, task!.id);
  });
}
export async function patchTask(ctx: Context, id: string, input: PatchInput, files: TaskFile[] = []) {
  const timezone = input.recurrence ? (await getSettings(ctx.organizationId)).timezone : null;
  if (input.links?.length) {
    const sql = getSql(),
      member = await memberId(sql, ctx);
    const saved = await accessible(sql, ctx, member, id);
    if (!(await canManageTask(sql, ctx.organizationId, member, saved)))
      throw new TaskError(
        403,
        "Somente quem criou a tarefa ou é responsável pode editá-la.",
      );
    const added = input.links.filter(
      (v) => !saved.links.some((p) => p.kind === v.kind && p.id === v.id),
    );
    if (added.length)
      await validateTaskLinks(ctx.organizationId, added, ctx.userId, viewerOf(ctx));
  }
  return getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx),
      prior = await accessible(tx, ctx, me, id, "update");
    if (!(await canManageTask(tx, ctx.organizationId, me, prior)))
      throw new TaskError(
        403,
        "Somente quem criou a tarefa ou é responsável pode editá-la.",
      );
    if (prior.revision !== input.revision)
      throw new TaskError(
        409,
        "A tarefa foi alterada por outra pessoa. Atualize a ficha antes de salvar.",
      );
    const priorDue = prior.dueAt ? new Date(prior.dueAt).toISOString() : null;
    const due =
      input.dueAt === undefined
        ? priorDue
        : input.dueAt
          ? new Date(input.dueAt).toISOString()
          : null;
    const minutes =
      input.reminderMinutes !== undefined
        ? input.reminderMinutes
        : due
          ? prior.reminderMinutes
          : null;
    checkReminder(due, minutes);
    const assignee = input.assigneeId ?? prior.assigneeId,
      participants = input.participantIds
        ? [...new Set(input.participantIds)].sort()
        : prior.participantIds;
    const coassignees = [...new Set(input.coassigneeIds ?? prior.coassigneeIds)].filter(id => id !== assignee).sort();
    if (input.assigneeId || input.participantIds || input.coassigneeIds)
      await validateMembers(tx, ctx.organizationId, [
        ...(input.assigneeId ? [input.assigneeId] : []),
        ...(input.participantIds ?? []),
        ...(input.coassigneeIds ?? []),
      ]);
    const links = input.links ? uniqueLinks(input.links) : prior.links;
    await tx`select set_config('crm.task_author',${me},true)`;
    const extra=options(input,due,prior);
    if(input.dependencyIds)await validateDependencies(tx,ctx,me,extra.deps,id,prior.parentId);
    const status = input.status ?? prior.status;
    const starting=input.timer==="start"||input.timer==="pomodoro";
    if(starting&&(status==="done"||prior.timerStartedAt))throw new TaskError(409,"Confira o cronômetro e a situação da tarefa.");
    const stopping=!!prior.timerStartedAt&&(input.timer==="stop"||status==="done");
    if(extra.deps.length&&(starting||status==="done"&&prior.status!=="done")){
      const [pending]=await tx`select from crm_task where organization_id=${ctx.organizationId} and id=any(${tx.array(extra.deps)}::uuid[]) and status='open' limit 1`;
      if(pending)throw new TaskError(409,"Conclua as tarefas das quais esta depende antes de prosseguir.");
    }
    if (status === "done" && prior.status !== "done" && !prior.parentId) {
      const [open] = await tx`select 1 from crm_task where organization_id=${ctx.organizationId}
        and parent_id=${id} and status='open' limit 1`;
      if (open) throw new TaskError(409, "Conclua as subtarefas em aberto antes de concluir a tarefa principal.");
    }
    if (status === "open" && prior.status === "done" && prior.parentId) {
      const [parent] = await tx`select status from crm_task where organization_id=${ctx.organizationId} and id=${prior.parentId} for update`;
      if (parent?.status === "done") throw new TaskError(409, "Reabra a tarefa principal antes de reabrir esta subtarefa.");
    }
    const description = input.description ?? prior.description;
    let descriptionHtml = prior.descriptionHtml ?? null;
    if (input.descriptionHtml !== undefined) {
      descriptionHtml = description ? sanitizeTaskRichText(input.descriptionHtml) : null;
    } else if (description !== prior.description) {
      descriptionHtml = null;
    }
    const reset =
      due !== priorDue ||
      minutes !== prior.reminderMinutes || JSON.stringify(extra.reminders)!==JSON.stringify(prior.reminders??[]) ||
      assignee !== prior.assigneeId ||
      status !== prior.status;
    const [task] = await tx<
      TaskRow[]
    >`update crm_task t set title=${input.title ?? prior.title},description=${description},description_html=${descriptionHtml},
    assignee_id=${assignee},coassignee_ids=${tx.array(coassignees)},participant_ids=${tx.array(participants)},due_at=${due},reminder_minutes=${minutes},status=${status},
    priority=${extra.priority},tags=${JSON.stringify(extra.tags)}::text::jsonb,start_at=${extra.start},estimate_minutes=${extra.estimate},
    pinned=${extra.pinned},favorite=${extra.favorite},dependency_ids=${tx.array(extra.deps)}::uuid[],reminders=${tx.array(extra.reminders)}::int[],
    spent_seconds=spent_seconds+case when ${stopping} then greatest(0,least(timer_limit,floor(extract(epoch from now()-timer_started_at))::int)) else 0 end,
    timer_started_at=case when ${starting} then now() when ${stopping} then null else timer_started_at end,
    timer_limit=case when ${starting} then ${input.timer==="pomodoro"?1500:null}::int when ${stopping} then null else timer_limit end,
    completed_at=case when ${status}='done' then coalesce(completed_at,now()) end,
    reminder_seen_at=case when ${reset} then null else reminder_seen_at end,
    links=${JSON.stringify(links)}::text::jsonb,revision=revision+1,updated_at=now()
    where id=${id} and organization_id=${ctx.organizationId} returning ${fields(tx)}`;
    await saveFiles(tx, id, me, files);
    if (input.listId !== undefined) await writeTaskList(tx, ctx.organizationId, me, id, input.listId);
    if (reset) await tx`delete from crm_task_coassignee_reminder where task_id=${id}`;
    else await tx`delete from crm_task_coassignee_reminder where task_id=${id} and not (member_id=any(${tx.array(coassignees)}::text[]))`;
    if (input.recurrence && timezone) {
      if (prior.seriesId || input.seriesUpdate) throw new TaskError(409, "Esta tarefa já faz parte de uma série.");
      await createSeries(tx, ctx.organizationId, me, { ...task!, listId: input.listId === undefined ? prior.listId : input.listId }, input.recurrence, timezone);
      return accessible(tx, ctx, me, id);
    }
    if (input.seriesUpdate)
      await updateSeries(tx, ctx.organizationId, me, { ...task!, listId: input.listId === undefined ? prior.listId : input.listId }, input.seriesUpdate);
    return files.length ? accessible(tx, ctx, me, id) : task!;
  });
}
export async function moveProjectTask(
  ctx: SessionContext, taskId: string, projectId: string, milestoneId: string | null, revision: number,
) {
  if (!canUseModule(ctx, "tasks", true)) throw new TaskError(403, "Você não pode editar tarefas.");
  const sql = getSql();
  const me = await memberId(sql, ctx);
  const task = await accessible(sql, ctx, me, taskId);
  const milestones = await sql<{id:string}[]>`select m.id from project_milestone m
    where m.organization_id=${ctx.organizationId} and m.project_id=${projectId}`;
  const ids = new Set(milestones.map(milestone => milestone.id));
  if (milestoneId && !ids.has(milestoneId)) throw new TaskError(422, "Escolha uma etapa deste projeto.");
  const sameProject = (link: TaskLink) =>
    (link.kind === "project" && link.id === projectId) ||
    (link.kind === "projectMilestone" && ids.has(link.id));
  if (!task.links.some(sameProject)) throw new TaskError(404, "Esta tarefa não está vinculada ao projeto.");
  const links = task.links.filter(link => !sameProject(link));
  links.push(milestoneId ? { kind: "projectMilestone", id: milestoneId } : { kind: "project", id: projectId });
  return patchTask(ctx, taskId, { links, revision });
}

export async function deleteTask(ctx: SessionContext, id: string, revision: number) {
  if (!canUseModule(ctx, "tasks", true))
    throw new TaskError(403, "Você não tem permissão para excluir tarefas.");

  await getSql().begin(async tx => {
    const me = await memberId(tx, ctx);
    const task = await accessible(tx, ctx, me, id, "update");
    if (task.creatorId !== me && task.assigneeId !== me)
      throw new TaskError(403, "Somente o criador ou o responsável pode excluir esta tarefa.");
    if (task.revision !== revision)
      throw new TaskError(409, "A tarefa foi alterada. Atualize a lista ou a ficha antes de excluir.");

    const [restricted] = await tx`select 1 from crm_task child where child.parent_id=${id}
      and not exists (
        select 1 from crm_task visible_child
        where visible_child.id=child.id and visible_child.organization_id=${ctx.organizationId}
        ${taskVisibility(tx, ctx, "visible_child")}
      ) limit 1`;
    if (restricted)
      throw new TaskError(403, "Há subtarefas que você não tem permissão para excluir.");

    if (task.seriesId) {
      const [series] = await tx`select active,creator_id from crm_task_series
        where organization_id=${ctx.organizationId} and id=${task.seriesId} for update`;
      if (series?.active && series.creator_id) {
        const [remaining] = await tx`select 1 from crm_task
          where organization_id=${ctx.organizationId} and series_id=${task.seriesId} and id<>${id} limit 1`;
        if (!remaining) throw new TaskError(409, "Pause a recorrência antes de excluir a última tarefa da série.");
      }
    }
    const [linked]=await tx`select 1 from crm_task other where other.organization_id=${ctx.organizationId}
      and other.id<>${id} and other.parent_id is distinct from ${id}
      and other.dependency_ids && array(select id from crm_task where organization_id=${ctx.organizationId} and (id=${id} or parent_id=${id})) limit 1`;
    if(linked)throw new TaskError(409,"Remova as dependências em outras tarefas antes de excluir.");
    await tx`delete from crm_task where id=${id} and organization_id=${ctx.organizationId}`;
  });
}

function canRemoveFile(task: TaskRow, member: string, uploadedBy: string | null) {
  return member === uploadedBy || member === task.creatorId || member === task.assigneeId;
}

async function fileMetadata(tx: TransactionSql, ctx: Context, task: TaskRow, member: string) {
  const id = task.id;
  const viewer = viewerOf(ctx);
  const writable = !!viewer && canUseModule(viewer, "tasks", true);
  const files = await tx<FileMetadata[]>`select id,name,mime,size,comment_id as "commentId",
    uploaded_by as "uploadedBy",created_at as "createdAt" from crm_task_attachment
    where task_id=${id} order by created_at,id`;
  return files.map(file => ({
    ...file,
    canRemove: writable && canRemoveFile(task, member, file.uploadedBy),
    url: `/api/tasks/${id}/attachments/${file.id}`,
  }));
}

export async function listTaskFiles(ctx: Context, id: string) {
  return getSql().begin(async tx => {
    const me = await memberId(tx, ctx);
    const task = await accessible(tx, ctx, me, id, "share");
    return fileMetadata(tx, ctx, task, me);
  });
}

export async function taskDetails(ctx: Context, id: string) {
  const detail = await getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx),
      task = await accessible(tx, ctx, me, id, "share");
    const {comments,hasOlderComments} = await commentPage(tx,id);
    const attachments = await fileMetadata(tx, ctx, task, me);
    const [recurrence] = task.seriesId ? await tx`select weekdays,frequency,interval_count as interval,lead_days as "leadDays",
      next_create as "nextCreate",(active and creator_id is not null) active,revision,creator_id=${me} as "canManage"
      from crm_task_series where organization_id=${ctx.organizationId} and id=${task.seriesId}` : [];
    const events=await tx`select changes,author_id as "authorId",at from crm_task_history where task_id=${id} order by id desc limit 100`;
    return { events,task, comments, hasOlderComments, attachments, recurrence: recurrence ?? null, parent: await parentForMember(tx, ctx.organizationId, task.parentId, me) };
  });
  const resolvedLinks = detail.task.links.length
    ? await resolveTaskLinks(ctx.organizationId, detail.task.links, ctx.userId, viewerOf(ctx))
    : [];
  return { ...detail, resolvedLinks };
}
async function commentPage(tx: TransactionSql, id: string, before?: string) {
  const rows = await tx`select c.id,c.author_id as "authorId",c.body,c.body_html as "bodyHtml",c.created_at as "createdAt",
    array(select m.member_id from crm_task_mention m where m.comment_id=c.id order by m.member_id) as "mentionedIds"
    from crm_task_comment c where c.task_id=${id}
    ${before ? tx`and (c.created_at,c.id)<(select prev.created_at,prev.id from crm_task_comment prev where prev.id=${before} and prev.task_id=${id})` : tx``}
    order by c.created_at desc,c.id desc limit 31`;
  return { comments: rows.slice(0,30), hasOlderComments: rows.length>30 };
}
export async function olderTaskComments(ctx: Context,id:string,before:string) {
  return getSql().begin(async tx => {
    await accessible(tx,ctx,await memberId(tx,ctx),id,"share");
    return commentPage(tx,id,before);
  });
}
export async function addTaskComment(
  ctx: Context, id: string, body: string, mentions: string[] = [], bodyHtml?: string | null,
  files: TaskFile[] = [],
) {
  if (!body.trim() && !files.length) throw new TaskError(422, "Escreva um comentário ou adicione um anexo.");
  return getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx);
    const task = await accessible(tx, ctx, me, id, "share");
    const mentioned = [...new Set(mentions)].filter(id=>id!==me);
    const people = new Set([task.creatorId,task.assigneeId,...task.coassigneeIds,...task.participantIds]);
    if (mentioned.some(id=>!people.has(id))) throw new TaskError(422,"Compartilhe a tarefa com a pessoa antes de mencioná-la.");
    if (mentioned.length) await validateMembers(tx,ctx.organizationId,mentioned);
    const [row] = await tx<{id:string;authorId:string;body:string;bodyHtml:string|null;createdAt:Date}[]>`
      insert into crm_task_comment(task_id,author_id,body,body_html)
      values(${id},${me},${body},${body ? sanitizeTaskRichText(bodyHtml) : null})
      returning id,author_id as "authorId",body,body_html as "bodyHtml",created_at as "createdAt"`;
    if (mentioned.length) await tx`insert into crm_task_mention(comment_id,member_id) select ${row!.id}::uuid,unnest(${tx.array(mentioned)}::text[])`;
    const attachments = await saveFiles(tx, id, me, files, row!.id);
    return {...row!,mentionedIds:mentioned, attachments};
  });
}
async function saveFiles(
  tx: TransactionSql, taskId: string, memberId: string, files: TaskFile[], commentId: string | null = null,
) {
  const attachments = [];
  for (const file of files) {
    const [row] = await tx<FileMetadata[]>`insert into crm_task_attachment(task_id,comment_id,uploaded_by,name,mime,size,content)
      values(${taskId},${commentId},${memberId},${file.name},${file.mime},${file.content.length},${file.content})
      returning id,name,mime,size,comment_id as "commentId",uploaded_by as "uploadedBy",created_at as "createdAt"`;
    attachments.push({ ...row!, url: `/api/tasks/${taskId}/attachments/${row!.id}` });
  }
  return attachments;
}

export async function attachTaskFiles(ctx: Context, id: string, files: TaskFile[]) {
  return getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx);
    await accessible(tx, ctx, me, id, "share");
    return saveFiles(tx, id, me, files);
  });
}
export async function attachTaskFile(ctx: Context, id: string, file: TaskFile) {
  return (await attachTaskFiles(ctx, id, [file]))[0]!;
}
export async function removeTaskFile(ctx: SessionContext, id: string, attachmentId: string) {
  if (!canUseModule(ctx, "tasks", true))
    throw new TaskError(403, "Você não tem permissão para remover anexos.");

  await getSql().begin(async tx => {
    const me = await memberId(tx, ctx);
    const task = await accessible(tx, ctx, me, id, "update");
    const [file] = await tx<Pick<FileMetadata, "uploadedBy">[]>`select uploaded_by as "uploadedBy"
      from crm_task_attachment where task_id=${id} and id=${attachmentId} for update`;
    if (!file) throw new TaskError(404, "Anexo não encontrado.");
    if (!canRemoveFile(task, me, file.uploadedBy))
      throw new TaskError(403, "Somente quem enviou o anexo, criou a tarefa ou é o responsável principal pode removê-lo.");

    await tx`delete from crm_task_attachment where task_id=${id} and id=${attachmentId}`;
    await tx`insert into crm_task_history(task_id, author_id, changes)
      values (${id}, ${me}, array['attachment_removed'])`;
  });
}

export async function readTaskFile(
  ctx: Context,
  id: string,
  attachmentId: string,
) {
  return getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx);
    await accessible(tx, ctx, me, id, "share");
    const [file] = await tx<
      { name: string; mime: string; content: Buffer }[]
    >`select name,mime,content from crm_task_attachment where task_id=${id} and id=${attachmentId}`;
    if (!file) throw new TaskError(404, "Anexo não encontrado.");
    return file;
  });
}

export async function setMyTaskList(ctx: Context, taskId: string, listId: string | null) {
  return getSql().begin(async (tx) => {
    const member = await memberId(tx, ctx);
    await accessible(tx, ctx, member, taskId, "share");
    await writeTaskList(tx, ctx.organizationId, member, taskId, listId);
  });
}

export async function listSubtasks(ctx: Context, id: string) {
  return getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx);
    await accessible(tx, ctx, me, id, "share");
    return tx<TaskRow[]>`select ${fields(tx)} from crm_task t
      where t.organization_id=${ctx.organizationId} and t.parent_id=${id} ${taskVisibility(tx, viewerOf(ctx))}
      order by t.status='done', t.due_at nulls last,t.created_at,t.id`;
  });
}
