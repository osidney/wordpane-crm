import {canUseModule} from "@/lib/auth/crm-access"
import {getSql} from "@/lib/db"
import { legacyResultsAccess } from "@/server/analytics/report-access";
import { apiError, withAuth } from "@/lib/api";
import { getBranding } from "@/server/branding";
import { PeriodError, periodFromRequest } from "@/server/analytics/period";
import { salesBlock } from "@/server/analytics/sales";

export const dynamic = "force-dynamic";

/** 019 — Ventas y embudo del periodo (`?from=AAAA-MM-DD&to=AAAA-MM-DD`). */
export const GET = withAuth(async (session, req: Request) => {
  if (!legacyResultsAccess(session,"sales")) return apiError(403,"permission","Seu perfil não permite consultar este relatório.");
  try {
    const [period, branding] = await Promise.all([
      periodFromRequest(session.organizationId, new URL(req.url)),
      getBranding(session.organizationId),
    ]);
    const funnels=[...new Set(new URL(req.url).searchParams.getAll("funil"))]
    const contacts = canUseModule(session, "contacts");
    const report = await salesBlock(session.organizationId, period, branding.currency, funnels, {
      attribution: contacts && legacyResultsAccess(session, "ads"),
    });
    if (!contacts) return Response.json(report);
    const pg=getSql()
    const labels=await pg`select t.id,t.name,t.category,t.color,t.hex,count(*)::int as count,count(*) filter(where st.kind='won')::int won,
      coalesce(sum(l.amount_cents) filter(where st.kind='won' and l.currency=${branding.currency}),0)::float8 as cents
      from lead l join pipeline_stage st on st.organization_id=l.organization_id and st.id=l.stage_id
      join crm_contact_label a on a.organization_id=l.organization_id and a.contact_id=l.contact_id
      join crm_label t on t.organization_id=a.organization_id and t.id=a.label_id and not t.archived
      where l.organization_id=${session.organizationId} and l.created_at>=${period.start.toISOString()} and l.created_at<${period.end.toISOString()}
      and (not exists(select 1 from conversation v where v.organization_id=l.organization_id and v.contact_id=l.contact_id and v.is_test)
        or exists(select 1 from conversation v where v.organization_id=l.organization_id and v.contact_id=l.contact_id and not v.is_test))
      and l.removed_from_funnel_at is null ${funnels.length?pg`and st.funnel_id=any(${funnels}::text[])`:pg``}
      group by t.id,t.name,t.category,t.color,t.hex order by cents desc,count(*) desc,t.name`
    return Response.json({...report,labels})
  } catch (err) {
    if (err instanceof PeriodError) {
      return apiError(422, "invalid_period", err.message);
    }
    throw err;
  }
});
