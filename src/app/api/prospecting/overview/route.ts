import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { companyRoute } from "@/server/prospecting/company-http";
import { radarSummary } from "@/server/prospecting/radar";
export const GET = companyRoute(async (s) => {
  const org = s.organizationId,
    sql = getSql();
  const [[inventory], [deals], origins, summary, attention, signals] =
    await Promise.all([
      sql`select count(*)::int total,count(*) filter(where status='qualified')::int qualified,count(contact_id)::int contacts,
 count(*) filter(where status='new')::int fresh,count(*) filter(where status<>'discarded' and next_due<now())::int late
 from prospect_company c where organization_id=${org} and (not exists(select 1 from prospect_discovery where organization_id=c.organization_id and company_id=c.id) or exists(select 1 from prospect_discovery where organization_id=c.organization_id and company_id=c.id and removed_at is null))`,
      canUseModule(s, "pipeline")
        ? sql`select count(*)::int total,count(distinct company_id)::int companies from prospect_deal where organization_id=${org}`
        : [],
      sql`select source,count(distinct d.company_id)::int as n from prospect_discovery d cross join lateral unnest(d.sources) source
 where d.organization_id=${org} and d.removed_at is null group by source order by n desc,source limit 5`,
      radarSummary(org),
      sql`select c.name,c.id,d.automation_note note from prospect_discovery d join prospect_company c on c.organization_id=d.organization_id and c.id=d.company_id
 where d.organization_id=${org} and d.removed_at is null and d.automation_note is not null order by d.found_at desc limit 5`,
      sql`select c.name,r.service,r.kind,r.reason,r.score from prospect_radar_signal r join prospect_company c on c.organization_id=r.organization_id and c.id=r.company_id
 join prospect_discovery d on d.organization_id=r.organization_id and d.search_id=r.search_id and d.company_id=r.company_id
 join prospect_radar_rule t on t.organization_id=r.organization_id and t.id=r.rule_id
 where r.organization_id=${org} and r.status='pending' and c.status<>'discarded' and d.removed_at is null
 order by r.score desc,r.detected_at desc limit 3`,
    ]);
  return Response.json(
    { inventory, deals, origins, summary, attention, signals },
    { headers: { "Cache-Control": "private, no-store" } },
  );
});
