import type { ISql } from "postgres";
import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { TaskError } from "./model";

type Context = Pick<SessionContext, "organizationId" | "userId">;

export async function myTaskLists(ctx: Context) {
  return getSql()<{ id: string; name: string }[]>`
    select l.id, l.name from crm_task_list l
    join member m on m.id=l.member_id and m.organization_id=l.organization_id
    where l.organization_id=${ctx.organizationId} and m.user_id=${ctx.userId}
    order by lower(l.name), l.id`;
}

export async function createTaskList(ctx: Context, name: string) {
  const [list] = await getSql()`insert into crm_task_list(organization_id,member_id,name)
    select m.organization_id,m.id,${name} from member m
    where m.organization_id=${ctx.organizationId} and m.user_id=${ctx.userId}
    on conflict do nothing returning id,name`;
  if (!list) throw new TaskError(409, "Já existe uma lista com esse nome ou o acesso à equipe mudou.");
  return list;
}

// Each member organizes shared work independently. Subtasks follow the parent unless explicitly filed.
export function personalListJoin(sql: ISql, member?: string | ReturnType<ISql>) {
  return sql`left join lateral (
    select l.id,l.name from crm_task_list_item i
    join crm_task_list l on l.id=i.list_id and l.organization_id=i.organization_id and l.member_id=i.member_id
    where i.organization_id=t.organization_id and i.member_id=${member ?? sql`t.assignee_id`}
      and i.task_id in (t.id,t.parent_id)
    order by (i.task_id=t.id) desc limit 1
  ) personal_list on true`;
}

export async function writeTaskList(sql: ISql, org: string, member: string, taskId: string, listId: string | null) {
  if (!listId) {
    await sql`delete from crm_task_list_item where organization_id=${org} and member_id=${member} and task_id=${taskId}`;
    return;
  }
  const rows = await sql`insert into crm_task_list_item(task_id,member_id,organization_id,list_id)
    select ${taskId},l.member_id,l.organization_id,l.id from crm_task_list l
    where l.id=${listId} and l.organization_id=${org} and l.member_id=${member}
    on conflict (task_id,member_id) do update set list_id=excluded.list_id returning list_id`;
  if (!rows.length) throw new TaskError(422, "Escolha uma das suas listas de tarefas.");
}
