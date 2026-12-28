import { getSql } from "@/lib/db";
import { canConfigure } from "@/lib/auth/roles";
import { canUseModule } from "@/lib/auth/crm-access";
import { nativeLinkFilter } from "@/server/access/scope";
import { checkProposalContact, documentRoute } from "@/server/proposals/http";

export const GET = documentRoute(
  async (session, _req, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const leadId = new URL(_req.url).searchParams.get("leadId") || undefined;
    await checkProposalContact(session, id, leadId);
    const sql = getSql();
    const show = canUseModule(session, "pipeline");
    const proposals = await sql`select
    ${show ? sql`l.id as "leadId",coalesce(l.deal_title,l.service_name,
      case when l.id is not null then 'Negociação · ' || st.name end) as "dealTitle",` : sql``}
    p.id,p.title,p.status,p.total_cents as "totalCents",f.proposal_sent_at as "sentAt",
    c.delivery,c.payment_status as "paymentStatus",f.environment,f.billing_error as "billingError"
    from crm_proposal p
    join contact ct on ct.organization_id=p.organization_id and ct.id=p.contact_id
    ${show ? sql`left join lead l on l.organization_id=p.organization_id and l.id=p.lead_id and l.contact_id=p.contact_id
    left join pipeline_stage st on st.id=l.stage_id and st.organization_id=l.organization_id` : sql``}
    left join crm_proposal_fulfillment f on f.organization_id=p.organization_id and f.proposal_id=p.id
    left join asaas_charge c on c.organization_id=p.organization_id and c.id=p.id::text
    where p.organization_id=${session.organizationId}
      ${nativeLinkFilter(sql,session,"contact","ct")}
      ${leadId ? sql`and p.contact_id=${id} and p.lead_id=${leadId}` : sql`and (p.contact_id=${id} or f.recipient_id=${id})`}
    order by p.updated_at desc,p.id`;
    return Response.json({ proposals, canManage: canConfigure(session.role) });
  },
);
