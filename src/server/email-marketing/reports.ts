import { getSql } from "@/lib/db";
import type { Stats, Campaign, Sale, Report } from "@/lib/email-marketing/campaign";
import { getBranding } from "@/server/branding";

export const emptyStats = (): Stats => ({
  total: 0,
  sent: 0,
  accepted: 0,
  delivered: 0,
  opens: 0,
  clicks: 0,
  unsubs: 0,
  bounces: 0,
  complaints: 0,
  skipped: 0,
  failed: 0,
  unknown: 0,
  pending: 0,
  deals: 0,
  sales: 0,
  cents: 0,
});

export async function campaigns(org: string) {
  return Array.from(
    await getSql()<Campaign[]>`select c.id,c.name,c.state,c.revision,c.updated_at as "updatedAt",
 c.scheduled_at as "scheduledAt",c.decision_at as "decisionAt",c.winner,c.spec->>'mode' as mode,c.spec->>'metric' as metric,
 (c.spec->>'hours')::int as hours,c.spec->'subjects' as subjects,l.name as "listName"
 from email_marketing_campaigns c left join email_marketing_lists l on l.organization_id=c.organization_id and l.id=c.spec->>'listId'
 where c.organization_id=${org} order by c.updated_at desc`,
  );
}

// Rank touches across campaigns before filtering. A later click cannot steal a closed sale.
async function attributed(org: string, currency: string, id?: string, until?: Date) {
  const sql = getSql();
  return sql<(Sale & { sample: boolean })[]>`
 with deals as (
  select l.*,l.created_at at time zone 'UTC' as created,
   case when stage.kind='won' and not win.approximate and l.contact_id=win.contact_id then win.won_at end as won
  from lead l join pipeline_stage stage on stage.organization_id=l.organization_id and stage.id=l.stage_id
  left join lateral (
   select h.occurred_at at time zone 'UTC' as won_at,h.approximate,h.contact_id
   from lead_stage_event h where h.organization_id=l.organization_id and h.lead_id=l.id and h.to_stage_kind='won'
   order by h.occurred_at,h.created_at,h.id limit 1
  ) win on true
  where l.organization_id=${org} and l.removed_from_funnel_at is null
   and not exists(select 1 from conversation cv where cv.organization_id=l.organization_id and cv.contact_id=l.contact_id and cv.is_test)
 )
 select d.id as "leadId",d.created,d.won,coalesce(nullif(d.service_name,''),nullif(d.deal_title,''),'Outras negociações') product,
 case when coalesce(d.currency,${currency})=${currency} then d.amount_cents end as cents,
 touch.campaign_id as "campaignId",touch.variant,touch.sample,touch.sent_at as sent,touch.name as contact,touch.clicked_at as click
 from deals d cross join lateral (
   select j.campaign_id,j.variant,j.sample,j.sent_at,j.name,k.clicked_at
   from email_marketing_jobs j join email_marketing_clicks k on k.organization_id=j.organization_id and k.job_id=j.id
   where j.organization_id=d.organization_id and j.contact_id=d.contact_id and j.sent_at is not null
     and k.clicked_at between coalesce(d.won,d.created)-interval '7 days' and coalesce(d.won,d.created)
   order by k.clicked_at desc,k.id desc limit 1
 ) touch where true ${id ? sql`and touch.campaign_id=${id}` : sql``}
 ${until ? sql`and d.won<=${new Date(until).toISOString()}` : sql``} order by d.won desc nulls last`;
}

export async function sampleStats(org: string, id: string, deadline: Date, includeSales: boolean) {
  const rows = await getSql()<
    { variant: number; accepted: number; clicks: number; opens: number }[]
  >`select variant,
 count(*) filter(where state in ('sent','complaint'))::int as accepted,
 count(*) filter(where clicked_at<=${new Date(deadline).toISOString()})::int as clicks,
 count(*) filter(where opened_at<=${new Date(deadline).toISOString()})::int as opens
 from email_marketing_jobs where organization_id=${org} and campaign_id=${id} and sample group by variant`;
  const v = [emptyStats(), emptyStats(), emptyStats()];
  for (const r of rows) Object.assign(v[r.variant]!, r);
  if (includeSales)
    for (const r of await attributed(org, (await getBranding(org)).currency, id, deadline))
      if (r.sample && r.won) v[r.variant]!.sales++;
  return v;
}

export async function reports(org: string, includeSales: boolean, analyze = true) {
  const sql = getSql();
  const { currency } = await getBranding(org);
  const [list, stats, sales, days, links] = await Promise.all([
    campaigns(org),
    !analyze ? [] : sql<(Stats & { id: string; variant: number; sample: boolean })[]>`
   select campaign_id id,variant,sample,count(*)::int as total,
    count(*) filter(where sent_at is not null or state='bounce')::int as sent,
    count(*) filter(where state in ('sent','complaint'))::int as accepted,
    count(*) filter(where delivered_at is not null and state!='bounce')::int as delivered,
    count(clicked_at)::int as clicks,count(opened_at)::int as opens,count(unsubscribed_at)::int as unsubs,
    count(*) filter(where state='bounce')::int as bounces,count(*) filter(where state='complaint')::int as complaints,
    count(*) filter(where state='failed')::int as failed,count(*) filter(where state='unknown')::int as unknown,
    count(*) filter(where state='skipped')::int as skipped,count(*) filter(where state in ('pending','held','sending'))::int as pending
    from email_marketing_jobs where organization_id=${org} group by campaign_id,variant,sample`,
    includeSales && analyze ? attributed(org, currency) : [],
    !analyze ? [] : sql<{ id: string; date: string; opens: number; clicks: number }[]>`
    select j.campaign_id id,to_char(t.event_at at time zone 'America/Sao_Paulo','YYYY-MM-DD') as date,
     count(*) filter(where t.kind='open')::int as opens,count(*) filter(where t.kind='click')::int as clicks
    from email_marketing_jobs j cross join lateral (values ('open',j.opened_at),('click',j.clicked_at)) t(kind,event_at)
    where j.organization_id=${org} and t.event_at is not null group by 1,2 order by 2`,
    !analyze ? [] : sql<
      { id: string; url: string; clicks: number }[]
    >`select j.campaign_id id,k.url,count(distinct j.id)::int clicks
   from email_marketing_clicks k join email_marketing_jobs j on j.organization_id=k.organization_id and j.id=k.job_id
   where k.organization_id=${org} group by j.campaign_id,k.url order by clicks desc`,
  ]);
  const items = new Map<string, Report>(
    list.map((campaign) => [
      campaign.id,
      {
        campaign,
        stats: emptyStats(),
        variants: [emptyStats(), emptyStats(), emptyStats()],
        sales: [],
        days: [],
        links: [],
      },
    ]),
  );
  for (const row of stats) {
    const item = items.get(row.id);
    if (!item) continue;
    for (const k of Object.keys(item.stats) as (keyof Stats)[]) {
      item.stats[k] += row[k] ?? 0;
      if (row.sample) item.variants[row.variant]![k] += row[k] ?? 0;
    }
  }
  for (const row of sales) {
    const item = items.get(row.campaignId);
    if (!item) continue;
    item.stats.deals++;
    if (!row.won) continue;
    item.sales.push(row);
    item.stats.sales++;
    item.stats.cents += row.cents ?? 0;
    if (row.sample) item.variants[row.variant]!.sales++;
  }
  for (const r of links) items.get(r.id)?.links.push(r);
  for (const r of days) items.get(r.id)?.days.push(r);
  return { items: [...items.values()], currency, includeSales };
}
