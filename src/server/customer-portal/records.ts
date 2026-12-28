import { getSql } from "@/lib/db";
import { binding, config, service } from "@/server/clientfence/service";
import { invoiceUrl } from "@/server/asaas/client";
import { invoices } from "@/server/asaas/subscriptions";
import { proposalsEnabled } from "@/server/proposals/access";
import { portalProposalPaths } from "@/server/proposals/service";
import { type PortalMember } from "./access";

export async function linkedPortalCustomer(member: PortalMember) {
  const conf = await config(member.org);
  return conf?.enabled ? binding(member.org, member.contactId, conf.baseUrl) : null;
}

export async function linkedRecords(member: PortalMember, kind: "orders" | "tickets" | "invoices", page: number) {
  const link = await linkedPortalCustomer(member);
  if (!link) return null;
  try {
    const provider = await service(member.org);
    return { state: "ready" as const, ...await provider.records(link.clientId, kind, page) };
  } catch {
    return { state: "unavailable" as const, pages: 0, items: [] };
  }
}

type Invoice = { serviceId?: string | null; subscriptionId?: string; id: string; title: string; amount: number; date: string; status: string; url: string | null };
export async function portalFinance(member: PortalMember, includeRecurring = true) {
  const { org, contactId } = member;
  const sql = getSql();
  const [charges, subscriptions] = await Promise.all([
    sql<Invoice[]>`
      select a.id,a.lead_id as "serviceId",a.description as title,a.amount_cents as amount,a.due_date as date,
        coalesce(a.payment_status,'PENDING') as status,a.invoice_url as url
      from asaas_charge a
      join conversation c on c.organization_id=a.organization_id and c.id=a.conversation_id
      join lead l on l.organization_id=a.organization_id and l.id=a.lead_id and l.contact_id=c.contact_id
      where a.organization_id=${org} and c.contact_id=${contactId} and a.environment='production'
        and a.create_state='ready' and a.provider_id is not null
      order by a.due_date desc,a.id limit 100`,
    includeRecurring ? sql<{ id: string; serviceId: string; providerId: string; title: string; state: string }[]>`
      select b.id,b.lead_id as "serviceId",b.provider_id as "providerId",b.description as title,b.state
      from recurring_billing b join lead l on l.organization_id=b.organization_id and l.id=b.lead_id
      where b.organization_id=${org} and l.contact_id=${contactId} and b.environment='production'
        and b.provider_id is not null order by b.created_at desc limit 25` : [],
  ]);
  let recurringUnavailable = false;
  const recurring = await Promise.all(subscriptions.map(async sub => {
    try {
      return (await invoices(org, "production", sub.providerId, 0)).data.map(payment => ({
        id: payment.id, subscriptionId: sub.id, serviceId: sub.serviceId, title: sub.title, amount: Math.round(payment.value * 100),
        date: payment.dueDate, status: payment.status, url: invoiceUrl(payment.invoiceUrl),
      }));
    } catch {
      recurringUnavailable = true;
      return [];
    }
  }));
  const entries: Invoice[] = [...charges.map(charge => ({ ...charge, url: invoiceUrl(charge.url) })), ...recurring.flat()]
    .sort((a,b) => b.date.localeCompare(a.date));
  return { entries, subscriptions, recurringUnavailable };
}

export async function portalProposals(member: PortalMember) {
  if (!await proposalsEnabled(member.org)) return [];
  const rows = await getSql()<{ id: string; serviceId: string | null; title: string; amount: number; validity: string; status: string; tokenHash: string }[]>`
    select id,lead_id as "serviceId",title,total_cents as amount,valid_until::text as validity,status,token_hash as "tokenHash"
    from crm_proposal where organization_id=${member.org} and contact_id=${member.contactId}
      and status in ('published','accepted')
    order by updated_at desc limit 100`;
  return rows.map(({ tokenHash, ...row }) => ({ ...row, links: portalProposalPaths(member.org, row.id, tokenHash) }));
}

export async function portalNextMeeting(member: PortalMember) {
  const [meeting] = await getSql()<{ date: Date }[]>`
    select scheduled_at as date from booking
    where organization_id=${member.org} and contact_id=${member.contactId}
      and kind='session' and status='agendada' and scheduled_at>now()
    order by scheduled_at limit 1`;
  return meeting;
}
