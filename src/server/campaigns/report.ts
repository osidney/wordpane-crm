import { getSql } from "@/lib/db";
import type { HistoryFilter, VariantStats } from "@/lib/campaign-report";

function reportScope(org: string, id: string, sql: ReturnType<typeof getSql>) {
  return sql`from wa_campaign_job j
    left join message m on m.id=j.message_id and m.organization_id=j.organization_id
    where j.organization_id=${org} and j.campaign_id=${id}`;
}

export function campaignVariantStats(org: string, id: string, sql = getSql()) {
  return sql<VariantStats[]>`select j.variant,
      count(*) filter (where j.step=1)::int recipients,
      count(*) filter (where j.step=1 and j.sent is not null)::int contacted,
      count(*) filter (where j.sent is not null)::int sent,
      count(*) filter (where m.status in ('delivered','read'))::int delivered,
      count(*) filter (where m.status='read')::int seen,
      count(*) filter (where m.status='failed' or j.state='failed')::int failed,
      count(*) filter (where j.state='uncertain' and m.status is distinct from 'failed')::int uncertain,
      count(distinct j.phone) filter (where j.replied is not null)::int replies
      ${reportScope(org, id, sql)} group by j.variant order by j.variant`;
}

export async function campaignReport(org: string, id: string, page: number, variant: number, status: HistoryFilter, sql = getSql()) {
  const scope = reportScope(org, id, sql);
  const disposition = sql`case
    when m.status='failed' then 'failed'
    when m.status in ('read','delivered') then m.status
    else j.state end`;
  const filter = status === "all" ? sql``
    : status === "replied" ? sql`and j.replied is not null`
    : sql`and (${disposition})=${status}`;
  const [variants, history] = await Promise.all([
    campaignVariantStats(org, id, sql),
    sql`select j.id,j.name,j.phone,j.step,j.variant,j.state,j.due,j.sent,j.claimed,j.replied,
      j.conversation_id,m.status receipt,(${disposition}) disposition,
      coalesce(j.detail, case when m.status='failed' then m.error end) detail,
      left(m.text,250) excerpt,m.type format
      ${scope} ${variant ? sql`and j.variant=${variant}` : sql``} ${filter}
      order by (j.sent is null and j.claimed is null),coalesce(j.sent,j.claimed) desc nulls last,j.due,j.id
      offset ${page * 50} limit 51`,
  ]);
  return { variants, rows: history.slice(0, 50), more: history.length > 50 };
}
