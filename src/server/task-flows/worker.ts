import { getSql } from "@/lib/db";
import type { TransactionSql } from "postgres";
import { type Event, type Flow, materialize } from "./store";
import type { Trigger } from "@/components/task-flows/kinds";
const modules: Partial<Record<Trigger, string>> = {
  project: "projects",
  campaign: "campaigns",
  proposal: "proposals",
  form: "forms",
  charge: "asaas",
  contract: "commerce",
  service: "commerce",
  renewal: "commerce",
  booking: "calendar",
  request: "customer_portal",
  prospect: "prospecting",
  email: "mailbox",
};
function source(tx: TransactionSql, f: Flow) {
  const org = f.organization_id;
  switch (f.trigger_kind) {
    case "project":
      return tx`select p.id::text key,(select min(ac.contact_id) from agency_contact ac where ac.organization_id=p.organization_id and ac.account_id=p.account_id having count(*)=1) contact,p.id::text ref,p.created_at at_time from agency_project p where p.organization_id=${org}`;
    case "campaign":
      return tx`select id::text key,null::text contact,id::text ref,created_at at_time from wa_campaign where organization_id=${org}`;
    case "lead":
      return tx`select e.id::text key,e.contact_id contact,e.lead_id ref,e.created_at at_time from lead_stage_event e join lead l on l.organization_id=e.organization_id and l.id=e.lead_id where e.organization_id=${org} and e.to_stage_id=${f.stage_id} and not e.approximate and l.removed_from_funnel_at is null`;
    case "form":
      return tx`select a.id::text key,l.contact_id contact,l.id ref,a.created_at at_time from form_answer a join lead l on l.organization_id=a.organization_id and l.id=a.lead_id where a.organization_id=${org}`;
    case "proposal":
      return tx`select id::text key,contact_id contact,contact_id ref,updated_at at_time from crm_proposal where organization_id=${org} and status='published'`;
    case "prospect":
      return tx`select id::text key,contact_id contact,id ref,created_at at_time from prospect_company where organization_id=${org}`;
    case "request":
      return tx`select id::text key,contact_id contact,contact_id ref,created_at at_time from customer_portal_request where organization_id=${org} and task_id is null`;
    case "booking":
      return tx`select id::text key,contact_id contact,id ref,scheduled_at + duration_minutes*interval '1 minute' at_time from booking where organization_id=${org} and not is_test and status<>'cancelada'`;
    case "charge":
      return tx`select a.id::text key,v.contact_id contact,a.id ref,(a.due_date::date+1)::timestamp at time zone 'America/Sao_Paulo' at_time from asaas_charge a join conversation v on v.organization_id=a.organization_id and v.id=a.conversation_id where a.organization_id=${org} and not v.is_test and a.environment='production' and a.create_state='ready' and a.payment_status='OVERDUE'`;
    case "renewal":
      return tx`select id::text key,contact_id contact,contact_id ref,(ends_on-30)::timestamp at time zone 'America/Sao_Paulo' at_time from commerce_contract where organization_id=${org} and state='active' and (${f.plan_id}::text is null or plan_id=${f.plan_id})`;
    case "contract":
    case "service":
      return tx`select c.id::text key,c.contact_id contact,c.contact_id ref,h.at at_time from commerce_contract c join commerce_history h on h.organization_id=c.organization_id and h.contract_id=c.id where c.organization_id=${org} and h.state=${f.trigger_kind === "service" ? "active" : "accepted"} and c.state in ('active','accepted') and (${f.plan_id}::text is null or c.plan_id=${f.plan_id})`;
    case "email":
      return tx`select a.id::text key,null::text contact,a.id ref,a.created_at at_time from crm_mail_message a join crm_mailbox b on b.id=a.mailbox_id where b.organization_id=${org} and b.active and a.state='received' and not a.outgoing and a.trashed_at is null`;
    case "message":
      return tx`select a.id::text key,c.contact_id contact,a.id ref,a.created_at at_time from message a join conversation c on c.organization_id=a.organization_id and c.id=a.conversation_id where a.organization_id=${org} and not c.is_test and not c.crm_confidential and a.direction='in'`;
    case "manual":
      return null;
  }
}
export async function runFlow(org: string, id: string) {
  return getSql().begin(async (tx) => {
    const [f] = await tx<
      (Flow & { since: string })[]
    >`select f.*,greatest(f.enabled_at,sm.activated_at)::text since from task_flow f
 join member m on m.id=f.creator_id and m.organization_id=f.organization_id and m.role='owner' and not m.team_invitation_pending
 join settings_module sm on sm.organization_id=f.organization_id and sm.module='tasks'
 where f.organization_id=${org} and f.id=${id} and f.enabled_at is not null for update of f skip locked`;
    if (!f) return;
    const mod = modules[f.trigger_kind],
      query = source(tx, f);
    if (!query) return;
    const [module] = mod
      ? await tx`select activated_at::text since from settings_module where organization_id=${org} and module=${mod}`
      : [{ since: f.since }];
    if (!module) return;
    const events = await tx<
      Event[]
    >`select e.key,e.ref,e.contact from (${query}) e
 where e.at_time>=greatest(${f.since}::timestamptz,${module.since}::timestamptz) and e.at_time<=now()
 and (e.contact is null or exists(select 1 from contact c where c.id=e.contact and c.organization_id=${org} and c.archived_at is null and not exists(select from conversation lab where lab.contact_id=c.id and lab.organization_id=c.organization_id and lab.is_test)))
 and not exists(select from task_flow_run r where r.organization_id=${org} and r.flow_id=${id} and r.event_key=e.key) order by e.at_time,e.key limit 25`;
    for (const event of events) await materialize(tx, f, event);
  });
}
export function startTaskFlows() {
  const g = globalThis as typeof globalThis & {
    flowTimer?: ReturnType<typeof setInterval>;
  };
  if (g.flowTimer) return;
  let busy = false;
  g.flowTimer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      for (const f of await getSql()`select organization_id,id from task_flow where enabled_at is not null`) {
        try {
          await runFlow(f.organization_id, f.id);
        } catch {
          console.warn("[tarefas] Falha ao processar modelo", f.id);
        }
      }
    } catch {
      console.warn("[tarefas] Não foi possível consultar automações.");
    } finally {
      busy = false;
    }
  }, 60000);
  g.flowTimer.unref();
}
