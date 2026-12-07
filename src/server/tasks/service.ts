import { taskVisibility } from "@/server/access/scope";
import { createHash, randomUUID } from "node:crypto";
import type { ISql, TransactionSql } from "postgres";
import { getSql } from "@/lib/db";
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
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
type Context = Pick<SessionContext, "organizationId" | "userId"> & Partial<SessionContext>;
const viewerOf = (ctx: Context) => ctx.role ? { ...ctx, role: ctx.role } : undefined;
const fields = (
  sql: ISql,
) => sql`t.id,t.parent_id as "parentId",t.title,t.description,t.description_html as "descriptionHtml",t.creator_id as "creatorId",t.assignee_id as "assigneeId",
  t.participant_ids as "participantIds",t.due_at as "dueAt",t.reminder_minutes as "reminderMinutes",
  t.status,t.links,t.revision,t.created_at as "createdAt",t.updated_at as "updatedAt",t.completed_at as "completedAt"`;
async function memberId(sql: ISql, ctx: Context) {
  const [member] =
    await sql`select id from member where organization_id=${ctx.organizationId} and user_id=${ctx.userId}`;
  if (!member) throw new TaskError(403, "Você não está na equipe.");
  return String(member.id);
}
const visible = (sql: ISql, member: string) =>
  sql`(t.creator_id=${member} or t.assignee_id=${member} or t.participant_ids @> array[${member}::text]
    or exists(select 1 from crm_task parent where parent.id=t.parent_id and parent.organization_id=t.organization_id
      and (parent.creator_id=${member} or parent.assignee_id=${member} or parent.participant_ids @> array[${member}::text])))`;
async function parentForMember(sql: ISql, org: string, id: string | null, member: string) {
  if (!id) return null;
  const [parent] = await sql<{id:string;title:string;canManage:boolean}[]>`
    select id,title,coalesce(creator_id=${member} or assignee_id=${member},false) as "canManage"
    from crm_task where id=${id} and organization_id=${org}
      and (creator_id=${member} or assignee_id=${member} or participant_ids @> array[${member}::text])`;
  return parent ?? null;
}
async function canManageTask(sql: ISql, org: string, member: string, task: TaskRow) {
  return member === task.creatorId || member === task.assigneeId ||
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
export async function listTasks(ctx: Context, scope: Scope = "mine") {
  const sql = getSql();
  const team = await teamDirectory(ctx.organizationId, ctx.userId);
  if (!team.current) throw new TaskError(403, "Você não está na equipe.");
  const member = team.current;
  const filter =
    scope === "shared"
      ? sql`t.participant_ids @> array[${member}::text]`
      : scope === "delegated"
        ? sql`t.creator_id=${member} and t.assignee_id is distinct from ${member}`
        : visible(sql, member);
  const items = await sql<
    TaskRow[]
  >`select ${fields(sql)},personal_list.id as "listId",personal_list.name as "listName" from crm_task t ${personalListJoin(sql, member)} where t.organization_id=${ctx.organizationId} and ${filter} ${taskVisibility(sql, viewerOf(ctx))}
 order by t.status='done',t.due_at asc nulls last,t.updated_at desc,t.id`;
  return { items, team };
}
export async function createTask(ctx: Context, input: CreateInput) {
  const links = uniqueLinks(input.links ?? []);
  if (links.length)
    await validateTaskLinks(ctx.organizationId, links, ctx.userId, viewerOf(ctx));
  return getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx);
    const assignee = input.assigneeId ?? me,
      participants = [...new Set(input.participantIds ?? [])].sort();
    const due = input.dueAt ? new Date(input.dueAt) : null,
      minutes = input.reminderMinutes ?? null;
    checkReminder(due, minutes);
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
    if (input.parentId) {
      const parent = await accessible(tx, ctx, me, input.parentId, "update");
      if (parent.creatorId !== me && parent.assigneeId !== me)
        throw new TaskError(403, "Somente o criador ou o responsável pode adicionar subtarefas.");
      if (parent.parentId) throw new TaskError(422, "Escolha uma tarefa principal.");
      if (parent.status === "done") throw new TaskError(409, "Reabra a tarefa principal para adicionar subtarefas.");
    }
    await validateMembers(tx, ctx.organizationId, [assignee, ...participants]);
    const [task] = await tx<
      TaskRow[]
    >`insert into crm_task as t (organization_id,parent_id,creator_id,assignee_id,participant_ids,title,description,description_html,due_at,reminder_minutes,links,request_id,request_hash)
    values(${ctx.organizationId},${input.parentId ?? null},${me},${assignee},${tx.array(participants)},${input.title},${input.description ?? ""},${descriptionHtml},${due?.toISOString() ?? null},${minutes},${JSON.stringify(links)}::text::jsonb,${requestId},${hash})
    returning ${fields(tx)}`;
    if (input.listId) await writeTaskList(tx, ctx.organizationId, me, task!.id, input.listId);
    return accessible(tx, ctx, me, task!.id);
  });
}
export async function patchTask(ctx: Context, id: string, input: PatchInput) {
  if (input.links?.length) {
    const sql = getSql(),
      member = await memberId(sql, ctx);
    const saved = await accessible(sql, ctx, member, id);
    if (!(await canManageTask(sql, ctx.organizationId, member, saved)))
      throw new TaskError(
        403,
        "Somente o criador e o responsável podem editar esta tarefa.",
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
        "Somente o criador e o responsável podem editar esta tarefa.",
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
    if (input.assigneeId || input.participantIds)
      await validateMembers(tx, ctx.organizationId, [
        ...(input.assigneeId ? [input.assigneeId] : []),
        ...(input.participantIds ?? []),
      ]);
    const links = input.links ? uniqueLinks(input.links) : prior.links;
    const status = input.status ?? prior.status;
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
      minutes !== prior.reminderMinutes ||
      assignee !== prior.assigneeId ||
      status !== prior.status;
    const [task] = await tx<
      TaskRow[]
    >`update crm_task t set title=${input.title ?? prior.title},description=${description},description_html=${descriptionHtml},
    assignee_id=${assignee},participant_ids=${tx.array(participants)},due_at=${due},reminder_minutes=${minutes},status=${status},
    completed_at=case when ${status}='done' then coalesce(completed_at,now()) end,
    reminder_seen_at=case when ${reset} then null else reminder_seen_at end,
    links=${JSON.stringify(links)}::text::jsonb,revision=revision+1,updated_at=now()
    where id=${id} and organization_id=${ctx.organizationId} returning ${fields(tx)}`;
    if (input.listId !== undefined) await writeTaskList(tx, ctx.organizationId, me, id, input.listId);
    return task!;
  });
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

    await tx`delete from crm_task where id=${id} and organization_id=${ctx.organizationId}`;
  });
}

export async function taskDetails(ctx: Context, id: string) {
  const detail = await getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx),
      task = await accessible(tx, ctx, me, id, "share");
    const {comments,hasOlderComments} = await commentPage(tx,id);
    const files =
      await tx`select id,name,mime,size,uploaded_by as "uploadedBy",created_at as "createdAt" from crm_task_attachment where task_id=${id} order by created_at,id`;
    const attachments = files.map((f) => ({
      ...f,
      url: `/api/tasks/${id}/attachments/${f.id}`,
    }));
    return { task, comments, hasOlderComments, attachments, parent: await parentForMember(tx, ctx.organizationId, task.parentId, me) };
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
) {
  return getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx);
    const task = await accessible(tx, ctx, me, id, "share");
    const mentioned = [...new Set(mentions)].filter(id=>id!==me);
    const people = new Set([task.creatorId,task.assigneeId,...task.participantIds]);
    if (mentioned.some(id=>!people.has(id))) throw new TaskError(422,"Compartilhe a tarefa com a pessoa antes de mencioná-la.");
    if (mentioned.length) await validateMembers(tx,ctx.organizationId,mentioned);
    const [row] = await tx<{id:string;authorId:string;body:string;bodyHtml:string|null;createdAt:Date}[]>`
      insert into crm_task_comment(task_id,author_id,body,body_html)
      values(${id},${me},${body},${sanitizeTaskRichText(bodyHtml)})
      returning id,author_id as "authorId",body,body_html as "bodyHtml",created_at as "createdAt"`;
    if (mentioned.length) await tx`insert into crm_task_mention(comment_id,member_id) select ${row!.id}::uuid,unnest(${tx.array(mentioned)}::text[])`;
    return {...row!,mentionedIds:mentioned};
  });
}
export async function attachTaskFile(
  ctx: Context,
  id: string,
  file: { name: string; mime: string; content: Buffer },
) {
  return getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx);
    await accessible(tx, ctx, me, id, "share");
    const [row] =
      await tx`insert into crm_task_attachment(task_id,uploaded_by,name,mime,size,content) values(${id},${me},${file.name},${file.mime},${file.content.length},${file.content})
  returning id,name,mime,size,uploaded_by as "uploadedBy",created_at as "createdAt"`;
    return { ...row, url: `/api/tasks/${id}/attachments/${row!.id}` };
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
