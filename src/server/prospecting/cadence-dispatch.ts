import { getSql } from "@/lib/db";
import { companyPhone } from "./company-model";
import { cadenceChecks } from "@/lib/prospect-cadence";

// Deleted company, new plan, changed destination, revoked permission or incoming response: fail closed.
export async function canDispatchCadence(
  org: string,
  id: string,
  channel: "email" | "whatsapp",
  destination: string,
) {
  const sql = getSql();
  const [c] =
    await sql`select c.phone,c.email,c.whatsapp,c.permissions,crm_cadence_stop(c) as stop,
 (select bool_and(w.allowed) from wa_marketing_permission w where w.organization_id=c.organization_id and w.phone=crm_prospect_phone(coalesce(nullif(c.whatsapp,''),c.phone))) as allowed
 from prospect_cadence_execution e join prospect_company c on c.organization_id=e.organization_id and c.id=e.company_id and c.cadence_started_at=e.started_at
 join settings_module m on m.organization_id=c.organization_id and m.module='prospecting'
 join member a on a.organization_id=c.organization_id and a.user_id=e.actor
 left join prospect_cadence_budget b on b.organization_id=e.organization_id
 where e.estimated_cents is not distinct from (case e.channel when 'email' then b.email when 'whatsapp' then b.whatsapp end)
 and (b.ceiling is null or (select bool_and(coalesce(x.final_cents,x.estimated_cents) is not null)
 and sum(coalesce(x.final_cents,x.estimated_cents))<=b.ceiling from prospect_cadence_execution x
 where x.organization_id=e.organization_id and x.company_id=e.company_id and x.started_at=e.started_at))
 and e.organization_id=${org} and e.id=${id}
 and (a.role in ('owner','admin') or a.id=c.cadence_owner)
 and (${channel}='email' or a.role='owner' or (a.crm_policy is null and a.role='admin') or a.crm_policy->'modules'->>'campaigns'='operate') and e.channel=${channel}
 and (a.role='owner' or a.crm_policy is null or a.crm_policy->'modules'->>'prospecting'='operate')
 and exists(select 1 from jsonb_array_elements(c.cadence_steps) s where (s->>'due')::timestamptz=e.due and s->>'channel'=e.channel and s->>'status'='done')`;
  if (!c || c.stop) return false;
  const whatsapp = companyPhone(c.whatsapp || c.phone);
  const check = cadenceChecks({
    phone: companyPhone(c.phone),
    email: c.email,
    permissions: c.permissions,
    whatsapp,
    waAllowed: c.allowed,
    discarded: false,
  })[channel];
  return (
    check.state === "registered" &&
    (channel === "email"
      ? c.email.trim().toLowerCase() === destination.toLowerCase()
      : whatsapp === destination)
  );
}
