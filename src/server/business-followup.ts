import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { taskVisibility } from "@/server/access/scope";

// Retornos de aulas experimentais e atendimentos de pets são tarefas vinculadas ao contato.
// A visibilidade da turma ou reserva por si só não dá acesso à tarefa de outro membro.
export async function visibleFollowups(viewer:SessionContext, ids:(string|null)[]) {
  const requested=ids.filter((id):id is string=>!!id);
  if(!requested.length || !canUseModule(viewer,"tasks") || !canUseModule(viewer,"contacts"))return new Set<string>();
  const db=getSql();
  const rows=await db<{id:string}[]>`
    select t.id from crm_task t
    join member m on m.organization_id=t.organization_id and m.user_id=${viewer.userId}
    join settings_module enabled on enabled.organization_id=t.organization_id and enabled.module='tasks'
    where t.organization_id=${viewer.organizationId} and t.id=any(${db.array(requested)}::uuid[])
      and (t.creator_id=m.id or t.assignee_id=m.id or m.id=any(t.coassignee_ids) or m.id=any(t.participant_ids)
        or exists(select 1 from crm_task parent where parent.organization_id=t.organization_id and parent.id=t.parent_id
          and (parent.creator_id=m.id or parent.assignee_id=m.id or m.id=any(parent.coassignee_ids) or m.id=any(parent.participant_ids))))
      ${taskVisibility(db,viewer)}`;
  return new Set(rows.map(row=>row.id));
}
