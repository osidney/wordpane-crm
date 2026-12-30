import type { CrmAccess } from "@/lib/auth/crm-access";
import { getSql } from "@/lib/db";

// Check the deal's contact and any delivery conversation on recurring_billing r.
export function scopedRecurringBilling({ memberId, policy }: CrmAccess) {
  const scope = policy?.scope ?? "all", triage = policy?.triage ?? true;
  return getSql()`(
    crm_can_read_link(r.organization_id,'lead',r.lead_id,${memberId},${scope},${triage})
    and (r.delivery_conversation is null or
      crm_can_read_link(r.organization_id,'conversation',r.delivery_conversation,${memberId},${scope},${triage}))
  )`;
}

// The payer (conversation v) can differ from the deal's contact on asaas_charge c.
export function scopedCharge({ memberId, policy }: CrmAccess) {
  const scope = policy?.scope ?? "all", triage = policy?.triage ?? true;
  return getSql()`(
    crm_can_read_link(c.organization_id,'lead',c.lead_id,${memberId},${scope},${triage})
    and not v.is_test and crm_can_read_contact(c.organization_id,v.contact_id,${memberId},${scope},${triage})
  )`;
}
