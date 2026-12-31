import { getSql } from "@/lib/db";
import { syncInter } from "@/server/inter/sync";
import { syncFiscal } from "@/server/fiscal/service";
import { createLeadForContact } from "@/server/inbox/lead-activity";
import { todayInBrazil } from "@/server/asaas/types";
import { bill, applyPayments } from "./billing";
import { prepararRenovacoes } from "./renew";

export async function jobs(org: string) {
  const sql = getSql(),
    today = todayInBrazil();
  const leads =
    await sql`select c.id,c.contact_id,c.lead_id from commerce_contract c where c.organization_id=${org} and c.snapshot->>'createLead'='true' and c.state not in ('cancelled','ended') and not exists(select from commerce_job j where j.organization_id=c.organization_id and j.contract_id=c.id and job='lead') order by c.created_at limit 40`;
  for (const c of leads) {
    const [exists] =
      await sql`select id from lead where organization_id=${org} and contact_id=${c.contact_id} and (${c.lead_id}::text is not null and id=${c.lead_id} or ${c.lead_id}::text is null and is_primary)`;
    if (
      exists ||
      (await createLeadForContact({
        organizationId: org,
        contactId: c.contact_id,
      }))
    )
      await sql`insert into commerce_job values(${org},${c.id},'lead') on conflict do nothing`;
  }
  await sql`with owner_member as (
 select id from member where organization_id=${org} and role='owner' and not team_invitation_pending order by created_at,id limit 1),
 actions as (select c.organization_id,c.id,case when c.ends_on<=${today}::date then 'expire' when c.ends_on-${today}::date=any(r.reminders) then 'renew:'||(c.ends_on-${today}::date) end job
 from commerce_contract c join commerce_rules r on r.organization_id=c.organization_id where c.organization_id=${org} and c.state='active' and (c.ends_on>${today}::date or 0=any(r.reminders))
 union all select organization_id,id,'setup' from commerce_contract where organization_id=${org} and state in ('accepted','active') and snapshot->>'createTask'='true'),
 fresh as (insert into commerce_job select a.* from actions a where job is not null and exists(select from owner_member) and exists(select from settings_module where organization_id=${org} and module='tasks') on conflict do nothing returning *)
 insert into crm_task(organization_id,creator_id,assignee_id,title,description,request_id,request_hash,due_at,reminder_minutes)
 select f.organization_id,m.id,m.id,left(concat(case f.job when 'setup' then 'Preparar serviço' when 'expire' then 'Revisar término' else 'Revisar renovação' end,' · ',c.snapshot->>'name',' · ',p.name),180),
 concat('Contrato ',c.id,' · Vigência até ',to_char(c.ends_on-1,'DD/MM/YYYY')),gen_random_uuid(),md5(f.job||f.contract_id),now()+interval '1 hour',60
 from fresh f join commerce_contract c on c.id=f.contract_id and c.organization_id=f.organization_id join contact p on p.id=c.contact_id and p.organization_id=c.organization_id cross join owner_member m`;
}
export async function syncOrders(org: string) {
  const sql = getSql();
  if (process.env.WORDPANE_LOCAL_SIMULATOR === "1") return;
  await sql`update commerce_order set state='rejected',note='Operação interrompida antes da criação da cobrança. Confira o pagador.' where organization_id=${org} and state='creating' and customer is null and next_sync<=now()`;
  const due =
    await sql`select contract_id,environment from commerce_order where organization_id=${org} and next_sync<=now() and state not in ('rejected','closed') group by contract_id,environment order by min(next_sync) limit 10`;
  for (const d of due) {
    try {
      await bill(org, d.contract_id, d.environment, false);
    } catch {
      console.warn("[contratos] Consulta de cobrança pendente.");
    }
  }
  const fresh =
    await sql`select c.id,r.environment from commerce_contract c join commerce_rules r on r.organization_id=c.organization_id where c.organization_id=${org} and c.accepted_at>=r.auto_from and c.state in ('accepted','active') and c.external_id is null and (c.parent_id is null or c.is_renewal) and c.ends_on>${todayInBrazil()} and not exists(select from commerce_order o where o.organization_id=c.organization_id and o.environment=r.environment and o.contract_id=c.id) and not exists(select from commerce_job j where j.organization_id=c.organization_id and j.contract_id=c.id and job='billing-review') order by c.accepted_at limit 10`;
  for (const c of fresh) {
    try {
      await bill(org, c.id, c.environment, true);
    } catch {
      await sql`insert into commerce_job values(${org},${c.id},'billing-review') on conflict do nothing`;
    }
  }
  await applyPayments(org);
}
export function startCommerce() {
  const instance = globalThis as typeof globalThis & {
    commerceTimer?: ReturnType<typeof setInterval>;
  };
  if (instance.commerceTimer) return;
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try {
      const enabled =
        await getSql()`select organization_id,module from settings_module where module in ('commerce','fiscal','inter')`;
      for (const m of enabled) {
        for (const run of m.module === "commerce"
          ? [jobs, prepararRenovacoes, syncOrders]
          : m.module === "inter" ? [syncInter] : [syncFiscal]) {
          try {
            await run(m.organization_id);
          } catch {
            console.warn("[serviços] Revisar rotina", run.name);
          }
        }
      }
    } catch {
      console.warn("[serviços] Consulta de módulos indisponível.");
    } finally {
      running = false;
    }
  }
  instance.commerceTimer = setInterval(() => void tick(), 60000);
  instance.commerceTimer.unref();
}
