import { z } from "zod";
import { canConfigure } from "@/lib/auth/roles";
import { getSql } from "@/lib/db";
import {
  companyRoute,
  invalidId,
  type CompanyParams,
} from "@/server/prospecting/company-http";

export const GET = companyRoute(
  async (session, _request, ctx: CompanyParams) => {
    const { id } = await ctx.params;
    if (!z.uuid().safeParse(id).success) return invalidId();
    if (!canConfigure(session.role)) return Response.json({ items: [] });
    const items =
      await getSql()`select c.id,c.name,c.state,j.state as delivery,j.replied from prospect_company p
    join settings_module sm on sm.organization_id=p.organization_id and sm.module='campaigns'
    join wa_campaign c on c.organization_id=p.organization_id
    left join lateral(select state,replied from wa_campaign_job where organization_id=p.organization_id and campaign_id=c.id and contact_id=p.contact_id order by step limit 1) j on true
    where p.id=${id} and p.organization_id=${session.organizationId} and p.contact_id is not null
    and ((c.state='draft' and (c.spec->'contactIds') ? p.contact_id) or j.state is not null)
    and not exists(select 1 from prospect_outreach o where o.organization_id=c.organization_id and o.campaign_id=c.id)
    order by c.created_at desc,c.id`;
    return Response.json({ items });
  },
);
