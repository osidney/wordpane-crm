import { getSql } from "@/lib/db";
import { canConfigure } from "@/lib/auth/roles";
import { documentRoute } from "@/server/proposals/http";

export const GET = documentRoute(
  async (session, _req, ctx: { params: Promise<{ id: string }> }) => {
    const { id } = await ctx.params;
    const proposals =
      await getSql()`select p.id,p.title,p.status,p.total_cents as "totalCents",f.proposal_sent_at as "sentAt",
    c.delivery,c.payment_status as "paymentStatus",f.environment,f.billing_error as "billingError"
    from crm_proposal p left join crm_proposal_fulfillment f on f.organization_id=p.organization_id and f.proposal_id=p.id
    left join asaas_charge c on c.organization_id=p.organization_id and c.id=p.id::text
    where p.organization_id=${session.organizationId} and (p.contact_id=${id} or f.recipient_id=${id})
    order by p.updated_at desc,p.id`;
    return Response.json({ proposals, canManage: canConfigure(session.role) });
  },
);
