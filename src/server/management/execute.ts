import { verifyReview } from "./reviews";
import { PgDialect } from "drizzle-orm/pg-core";
import { slaCycleStart } from "@/server/sla/response";
import type { TransactionSql } from "postgres";
import { managers, type Effect, type Finding } from "@/lib/management";
import { advanceManagedProposal } from "@/server/leads/stage-history";

// Fragmento SQL gerado apenas com identificador fixo. Revalida a mesma fila
// da caixa de entrada se uma resposta chegar entre o diagnóstico e a ação.
const cycle = new PgDialect().sqlToQuery(slaCycleStart("v"));
const stale = () =>
  new Error(
    "Os dados mudaram ou a ação não está disponível. Revise a recomendação.",
  );
async function authorize(
  tx: TransactionSql,
  org: string,
  member: string,
  action: string,
) {
  const [owner] =
    await tx`select id from member where organization_id=${org} and id=${member} and role='owner' and not team_invitation_pending for share`;
  if (!owner) throw new Error("O gestor precisa de um proprietário ativo.");
  if (["task", "priority", "followup"].includes(action)) {
    const [active] =
      await tx`select 1 from settings_module where organization_id=${org} and module='tasks' for share`;
    if (!active) throw new Error("Ative o módulo Tarefas para usar esta ação.");
    await tx`select set_config('crm.task_author',${member},true)`;
  }
}

export async function execute(
  tx: TransactionSql,
  org: string,
  memberId: string,
  item: Finding,
  runId: string,
): Promise<Effect> {
  const { source: id, action, target } = item;
  await authorize(tx, org, memberId, action);
  const base = { action, id, reversible: "yes", member: memberId };
  if (action === "stage" && target && item.code.startsWith("accepted:")) {
    const advanced = await advanceManagedProposal(
      tx,
      org,
      item.code.slice(9),
      id,
      target,
      { id: item.manager, name: managers[item.manager] ?? "Gestor" },
    );
    if (!advanced) throw stale();
    return { ...base, reversible: "no" };
  }
  if (action === "assign" && target === memberId) {
    if (cycle.params.length) throw stale();
    const [row] =
      await tx`update conversation v set assignee_id=${memberId},updated_at=clock_timestamp()
 where organization_id=${org} and id=${id} and assignee_id is null and not is_test and not archived and not crm_confidential
 and ${tx.unsafe(cycle.sql)} is not null
 and not exists(select from conversation_return r where r.organization_id=v.organization_id and r.conversation_id=v.id and r.due>now())
 and exists(select from contact c where c.organization_id=v.organization_id and c.id=v.contact_id and c.archived_at is null and not(v.channel='whatsapp' and c.wa_identity ~ '@g[.]us$'))
 returning updated_at::text stamp`;
    if (!row) throw stale();
    return { ...base, stamp: row.stamp };
  }
  if (action === "priority" && (target === "2" || target === "3")) {
    const [old] =
      await tx`select priority from crm_task where organization_id=${org} and id=${id} and status='open' and due_at<now() and priority<${Number(target)}
 and (creator_id=${memberId} or assignee_id=${memberId} or ${memberId}=any(coassignee_ids)) for update`;
    if (!old) throw stale();
    const [row] =
      await tx`update crm_task set priority=${Number(target)},revision=revision+1,updated_at=now() where organization_id=${org} and id=${id} returning revision`;
    if (!row) throw stale();
    return {
      ...base,
      previous: String(old.priority),
      revision: String(row.revision),
    };
  }
  if (action === "task" || action === "followup") {
    if (action === "followup") {
      const [lead] =
        await tx`select l.id from lead l join pipeline_stage s on s.id=l.stage_id and s.organization_id=l.organization_id and s.kind='open'
 join contact c on c.organization_id=l.organization_id and c.id=l.contact_id and c.archived_at is null
 where (l.next_due<now() or (l.next_due is null and coalesce(l.last_activity_at,l.created_at)<now()-interval '7 days')) and l.organization_id=${org} and l.id=${id} and l.removed_from_funnel_at is null
 and not exists(select from conversation v where v.organization_id=c.organization_id and v.contact_id=c.id and (v.is_test or v.crm_confidential))
 for share of l,c,s`;
      if (!lead) throw stale();
    }
    if (item.manager === "goals") {
      const [goal] =
        await tx`select id from intelligence_goal where organization_id=${org} and id=${id} and archived_at is null and allocations @> ${JSON.stringify([{ agent: target }])}::text::jsonb for share`;
      if (!goal || !target || item.code !== "quota") throw stale();
    }
    if (item.manager === "onboarding") {
      const [won] =
        await tx`select l.id from lead l join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id and s.kind='won'
 join contact p on p.organization_id=l.organization_id and p.id=l.contact_id and p.archived_at is null
 where l.organization_id=${org} and l.id=${id} and l.removed_from_funnel_at is null
 and not exists(select from conversation v where v.organization_id=l.organization_id and v.contact_id=l.contact_id and (v.is_test or v.crm_confidential))
 and exists(select from lead_stage_event e where e.organization_id=l.organization_id and e.lead_id=l.id and e.to_stage_kind='won' and e.occurred_at between now()-interval '7 days' and now())
 for share of l,p,s`;
      if (!won || item.code !== "new-win") throw stale();
    }
    await verifyReview(tx, org, memberId, item);
    const links =
      action === "followup" || item.manager === "onboarding"
        ? [{ kind: "lead", id }]
        : [];
    const title =
      (action === "followup" ? "Retorno interno · " : "") + item.title;
    const description = [managers[item.manager], item.detail, item.href].join(
      "\n",
    );
    const [task] =
      await tx`insert into crm_task(organization_id,creator_id,assignee_id,title,description,links,due_at,priority,request_id,request_hash)
 values(${org},${memberId},${memberId},${title.slice(0, 250)},${description.slice(0, 4000)},${JSON.stringify(links)}::text::jsonb,
 now()+${item.severity === 3 ? 2 : item.severity === 2 ? 24 : 72}::int*interval '1 hour',${item.severity},gen_random_uuid(),md5(${runId}::text))
 returning id,revision`;
    if (!task) throw stale();
    if (item.manager === "success" && item.code === "request") {
      const [linked] =
        await tx`update customer_portal_request set task_id=${task.id} where organization_id=${org} and id=${id} and task_id is null and status='open' returning id`;
      if (!linked) throw stale();
    }
    return {
      ...base,
      source: id,
      origin: item.href,
      id: task.id,
      revision: String(task.revision),
      runId,
    };
  }
  throw stale();
}

export async function undo(
  tx: TransactionSql,
  org: string,
  memberId: string,
  effect: Effect,
): Promise<void> {
  const { action, id, revision, stamp, previous, runId } = effect;
  if (
    !action ||
    !id ||
    effect.member !== memberId ||
    effect.reversible !== "yes"
  )
    throw stale();
  await authorize(tx, org, memberId, action);
  if (action === "assign" && stamp) {
    const [row] =
      await tx`update conversation set assignee_id=null,updated_at=clock_timestamp() where organization_id=${org} and id=${id} and assignee_id=${memberId} and updated_at=${stamp}::text::timestamptz and not archived and not is_test and not crm_confidential returning id`;
    if (row) return;
  }
  if (action === "priority" && previous && revision) {
    const [row] =
      await tx`update crm_task set priority=${Number(previous)},revision=revision+1,updated_at=now()
 where organization_id=${org} and id=${id} and revision=${Number(revision)} and status='open' and (creator_id=${memberId} or assignee_id=${memberId} or ${memberId}=any(coassignee_ids)) returning id`;
    if (row) return;
  }
  if ((action === "task" || action === "followup") && revision && runId) {
    const [task] =
      await tx`select id from crm_task where organization_id=${org} and id=${id} and creator_id=${memberId} and assignee_id=${memberId} and revision=${Number(revision)} and request_hash=md5(${runId}::text) and status='open' and timer_started_at is null and spent_seconds=0 for update`;
    if (!task) throw stale();
    const [row] =
      await tx`delete from crm_task t where organization_id=${org} and id=${id}
 and not exists(select from crm_task s where s.organization_id=t.organization_id and (s.parent_id=t.id or t.id=any(s.dependency_ids)))
 and not exists(select from crm_task_comment where task_id=t.id)
 and not exists(select from crm_task_attachment where task_id=t.id)
 and not exists(select from crm_task_list_item where task_id=t.id)
 returning id`;
    if (row) return;
  }
  throw stale();
}
