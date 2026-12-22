import type { TransactionSql } from "postgres";
import { getSql } from "@/lib/db";
import type { Trigger } from "@/components/task-flows/kinds";
export type Flow = {
  id: string;
  organization_id: string;
  creator_id: string;
  title: string;
  steps: string[];
  trigger_kind: Trigger;
  due_days: number;
  stage_id: string | null;
  plan_id: string | null;
};
export type Event = { key: string; contact: string | null; ref: string | null };
const refs: Record<Trigger, string> = {
  manual: "contact",
  lead: "lead",
  project: "project",
  campaign: "campaign",
  proposal: "contact",
  form: "lead",
  charge: "charge",
  contract: "contact",
  service: "contact",
  renewal: "contact",
  booking: "booking",
  request: "contact",
  prospect: "prospect",
  message: "message",
  email: "nativeMail",
};
// Reserva e criação atômicas. Não reutilizar um evento mesmo se a tarefa for apagada.
export async function materialize(tx: TransactionSql, f: Flow, event: Event) {
  const org = f.organization_id;
  const [lock] =
    await tx`insert into task_flow_run(organization_id,flow_id,event_key,contact_id)
 values(${org},${f.id},${event.key},${event.contact}) on conflict do nothing returning flow_id`;
  if (!lock) return;
  const links = event.ref
    ? [{ kind: refs[f.trigger_kind], id: event.ref }]
    : [];
  const [task] =
    await tx`insert into crm_task(organization_id,creator_id,assignee_id,title,links,due_at,request_id,request_hash)
 values(${org},${f.creator_id},${f.creator_id},${f.title},${JSON.stringify(links)}::text::jsonb,now()+${f.due_days}::int*interval '1 day',gen_random_uuid(),md5(${f.id + event.key})) returning id`;
  if (!task) throw new Error("Falha ao criar tarefa");
  if (f.steps.length)
    await tx`insert into crm_task(organization_id,parent_id,creator_id,assignee_id,title,due_at,created_at,request_id,request_hash)
 select ${org},${task.id},${f.creator_id},${f.creator_id},name,now()+${f.due_days}::int*interval '1 day'*pos/${f.steps.length}::int,now()+interval '1 millisecond'*pos,gen_random_uuid(),md5(name)
 from unnest(${tx.array(f.steps)}::text[]) with ordinality s(name,pos)`;
  await tx`update task_flow_run set task_id=${task.id} where organization_id=${org} and flow_id=${f.id} and event_key=${event.key}`;
  return String(task.id);
}
export async function sharedProgress(org: string, contact: string) {
  return getSql()<
    { label: string; done: number; total: number; finished: boolean }[]
  >`select r.client_label label,count(s.id) filter(where s.status='done')::int done,count(s.id)::int total,t.status='done' finished
 from task_flow_run r join crm_task t on t.organization_id=r.organization_id and t.id=r.task_id
 join settings_module sm on sm.organization_id=r.organization_id and sm.module='tasks'
 join task_flow f on f.organization_id=r.organization_id and f.id=r.flow_id
 join member m on m.organization_id=f.organization_id and m.id=f.creator_id and m.role='owner'
 left join crm_task s on s.organization_id=t.organization_id and s.parent_id=t.id
 where r.organization_id=${org} and r.contact_id=${contact} and r.client_label is not null
 group by t.id,r.client_label,r.created_at order by r.created_at desc`;
}
