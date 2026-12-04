import { createHash, randomUUID } from "node:crypto";
import type { ISql, TransactionSql } from "postgres";
import { getSql } from "@/lib/db";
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
import type { SessionContext } from "@/lib/auth/session";
type Context = Pick<SessionContext, "organizationId" | "userId">;
const fields = (
  sql: ISql,
) => sql`t.id,t.title,t.description,t.creator_id as "creatorId",t.assignee_id as "assigneeId",
  t.participant_ids as "participantIds",t.due_at as "dueAt",t.reminder_minutes as "reminderMinutes",
  t.status,t.links,t.revision,t.created_at as "createdAt",t.updated_at as "updatedAt",t.completed_at as "completedAt"`;
async function memberId(sql: ISql, ctx: Context) {
  const [member] =
    await sql`select id from member where organization_id=${ctx.organizationId} and user_id=${ctx.userId}`;
  if (!member) throw new TaskError(403, "Você não está na equipe.");
  return String(member.id);
}
const visible = (sql: ISql, member: string) =>
  sql`(t.creator_id=${member} or t.assignee_id=${member} or t.participant_ids @> array[${member}::text])`;
async function accessible(
  sql: ISql,
  ctx: Context,
  member: string,
  id: string,
  lock: "read" | "share" | "update" = "read",
) {
  const [task] = await sql<
    TaskRow[]
  >`select ${fields(sql)} from crm_task t where t.organization_id=${ctx.organizationId} and t.id=${id} and ${visible(sql, member)}
 ${lock === "update" ? sql`for update` : lock === "share" ? sql`for share` : sql``}`;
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
  >`select ${fields(sql)} from crm_task t where t.organization_id=${ctx.organizationId} and ${filter}
 order by t.status='done',t.due_at asc nulls last,t.updated_at desc,t.id`;
  return { items, team };
}
export async function createTask(ctx: Context, input: CreateInput) {
  const links = uniqueLinks(input.links ?? []);
  if (links.length)
    await validateTaskLinks(ctx.organizationId, links, ctx.userId);
  return getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx);
    const assignee = input.assigneeId ?? me,
      participants = [...new Set(input.participantIds ?? [])].sort();
    const due = input.dueAt ? new Date(input.dueAt) : null,
      minutes = input.reminderMinutes ?? null;
    checkReminder(due, minutes);
    const requestId = input.requestId ?? randomUUID();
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
    await validateMembers(tx, ctx.organizationId, [assignee, ...participants]);
    const [task] = await tx<
      TaskRow[]
    >`insert into crm_task as t (organization_id,creator_id,assignee_id,participant_ids,title,description,due_at,reminder_minutes,links,request_id,request_hash)
    values(${ctx.organizationId},${me},${assignee},${tx.array(participants)},${input.title},${input.description ?? ""},${due?.toISOString() ?? null},${minutes},${JSON.stringify(links)}::text::jsonb,${requestId},${hash})
    returning ${fields(tx)}`;
    return task!;
  });
}
export async function patchTask(ctx: Context, id: string, input: PatchInput) {
  if (input.links?.length) {
    const sql = getSql(),
      member = await memberId(sql, ctx);
    const saved = await accessible(sql, ctx, member, id);
    if (member !== saved.creatorId && member !== saved.assigneeId)
      throw new TaskError(
        403,
        "Somente o criador e o responsável podem editar esta tarefa.",
      );
    const added = input.links.filter(
      (v) => !saved.links.some((p) => p.kind === v.kind && p.id === v.id),
    );
    if (added.length)
      await validateTaskLinks(ctx.organizationId, added, ctx.userId);
  }
  return getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx),
      prior = await accessible(tx, ctx, me, id, "update");
    if (me !== prior.creatorId && me !== prior.assigneeId)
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
    const reset =
      due !== priorDue ||
      minutes !== prior.reminderMinutes ||
      assignee !== prior.assigneeId ||
      status !== prior.status;
    const [task] = await tx<
      TaskRow[]
    >`update crm_task t set title=${input.title ?? prior.title},description=${input.description ?? prior.description},
    assignee_id=${assignee},participant_ids=${tx.array(participants)},due_at=${due},reminder_minutes=${minutes},status=${status},
    completed_at=case when ${status}='done' then coalesce(completed_at,now()) end,
    reminder_seen_at=case when ${reset} then null else reminder_seen_at end,
    links=${JSON.stringify(links)}::text::jsonb,revision=revision+1,updated_at=now()
    where id=${id} and organization_id=${ctx.organizationId} returning ${fields(tx)}`;
    return task!;
  });
}
export async function taskDetails(ctx: Context, id: string) {
  const detail = await getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx),
      task = await accessible(tx, ctx, me, id, "share");
    const comments =
      await tx`select id,author_id as "authorId",body,created_at as "createdAt" from crm_task_comment where task_id=${id} order by created_at,id`;
    const files =
      await tx`select id,name,mime,size,uploaded_by as "uploadedBy",created_at as "createdAt" from crm_task_attachment where task_id=${id} order by created_at,id`;
    const attachments = files.map((f) => ({
      ...f,
      url: `/api/tasks/${id}/attachments/${f.id}`,
    }));
    return { task, comments, attachments };
  });
  const resolvedLinks = detail.task.links.length
    ? await resolveTaskLinks(ctx.organizationId, detail.task.links, ctx.userId)
    : [];
  return { ...detail, resolvedLinks };
}
export async function addTaskComment(ctx: Context, id: string, body: string) {
  return getSql().begin(async (tx) => {
    const me = await memberId(tx, ctx);
    await accessible(tx, ctx, me, id, "share");
    const [row] =
      await tx`insert into crm_task_comment(task_id,author_id,body) values(${id},${me},${body}) returning id,author_id as "authorId",body,created_at as "createdAt"`;
    return row!;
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
