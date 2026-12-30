import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { BillingError, ProviderError, type Access } from "./client";
import { readPayer, realContact } from "./recurring-recipient";
import { scopedCharge, scopedRecurringBilling } from "./finance-scope";

type Selection = {
  id: string;
  title: string;
  imported: boolean;
  customerId: string | null;
  contactId: string | null;
  contactName: string | null;
};

// A financial association is specific to one subscription. It is independent
// of the payer's WhatsApp recipient and never grants access to a CRM contact.
export async function financeSelections(
  session: SessionContext,
  environment: string,
  subscriptionsOnly = false,
) {
  const sql = getSql();
  const restricted = needsConversationFilter(session) ? session.access! : null;
  const visibility = restricted
    ? sql`and crm_can_read_contact(p.organization_id,p.id,${restricted.memberId},
            ${restricted.policy?.scope ?? "all"},${restricted.policy?.triage ?? true})`
    : sql``;
  // A second link to the same provider ID cannot bypass a local restriction.
  // A purely external subscription remains visible without its private CRM contact.
  const visibleSubscription = !restricted || sql`not exists (
    select 1 from recurring_billing r where r.organization_id=f.organization_id
      and r.environment=f.environment and r.provider_id=f.provider_id
      and ${scopedRecurringBilling(restricted)} is not true
  )`;
  const visibleCharge = !restricted || subscriptionsOnly || sql`not exists (
    select 1 from asaas_charge c
      left join conversation v on v.organization_id=c.organization_id and v.id=c.conversation_id
    where c.organization_id=f.organization_id and c.environment=f.environment
      and c.provider_id=f.provider_id and ${scopedCharge(restricted)} is not true
  )`;
  return sql<Selection[]>`
    select f.provider_id as id,f.title,f.batch_id is not null as imported,
      f.customer_id as "customerId",p.id as "contactId",p.name as "contactName"
    from finance_selection f
    left join contact p on p.organization_id=f.organization_id and p.id=f.contact_id
      and ${canUseModule(session, "contacts")} and ${realContact(sql)} ${visibility}
    where f.organization_id=${session.organizationId} and f.environment=${environment}
      and (${!subscriptionsOnly} or left(f.provider_id,4)='sub_')
      and ${visibleSubscription} and ${visibleCharge}
    order by f.title,f.provider_id`;
}

// Share the existing payer cache. A name lookup must not associate a contact
// or use another subscription's chosen contact for the same customer.
export async function payerNames(org: string, access: Access, ids: string[]) {
  const names = new Map<string, string>();
  const unique = [...new Set(ids)];
  if (!unique.length) return names;
  const stored = await getSql()`
    select customer_id,payer_name,fetched_at > now()-interval '1 day' as fresh
    from asaas_payer_link where organization_id=${org} and environment=${access.environment}
      and customer_id=any(${unique}::text[])`;
  const fresh = new Set<string>();
  for (const row of stored) {
    if (row.payer_name) names.set(row.customer_id, row.payer_name);
    if (row.fresh) fresh.add(row.customer_id);
  }
  const missing = unique.filter((id) => !fresh.has(id));
  let stop = false;
  for (let i = 0; !stop && i < missing.length; i += 5) {
    await Promise.all(
      missing.slice(i, i + 5).map(async (id) => {
        try {
          names.set(id, (await readPayer(org, access, id)).name);
        } catch (error) {
          if (!(error instanceof BillingError)) throw error;
          if (error instanceof ProviderError && [401, 429].includes(error.httpStatus))
            stop = true;
        }
      }),
    );
  }
  return names;
}
