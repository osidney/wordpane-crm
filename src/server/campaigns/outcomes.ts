import { getSql } from "@/lib/db";
import type { CampaignOutcomes, VariantOutcome } from "@/lib/campaign-report";

/**
 * One deal, one credit. Start from deals targeted by this campaign, then rank
 * eligible messages ACROSS campaigns. Filtering before ranking would double
 * count the same deal. An estimated win date cannot establish attribution.
 */
export async function campaignOutcomes(org: string, id: string, currency: string, sql = getSql()): Promise<CampaignOutcomes> {
  const variants = await sql<VariantOutcome[]>`
    with targets as (
      select distinct lead_id from wa_campaign_job
      where organization_id=${org} and campaign_id=${id} and lead_id is not null
        and state='sent' and sent is not null
    ), credited as (
      select touch.variant, l.amount_cents,
        (l.amount_cents is not null and coalesce(l.currency,${currency})=${currency}) priced
      from targets t
      join lead l on l.id=t.lead_id and l.organization_id=${org} and l.removed_from_funnel_at is null
      join pipeline_stage stage on stage.id=l.stage_id and stage.organization_id=l.organization_id and stage.kind='won'
      cross join lateral (
        select h.occurred_at at time zone 'UTC' won_at, h.approximate, h.contact_id
        from lead_stage_event h
        where h.organization_id=l.organization_id and h.lead_id=l.id and h.to_stage_kind='won'
        order by h.occurred_at, h.created_at, h.id limit 1
      ) win
      cross join lateral (
        select j.variant, j.campaign_id from wa_campaign_job j
        left join message m on m.organization_id=j.organization_id and m.id=j.message_id
        where j.organization_id=l.organization_id and j.lead_id=l.id and j.contact_id=l.contact_id
          and j.state='sent' and j.sent is not null and m.status is distinct from 'failed'
          and j.sent <= win.won_at and j.sent >= win.won_at - interval '7 days'
        order by j.sent desc, j.id desc limit 1
      ) touch
      where touch.campaign_id=${id} and not win.approximate and win.contact_id=l.contact_id
        and not exists (select 1 from conversation c where c.organization_id=l.organization_id and c.contact_id=l.contact_id and c.is_test)
    )
    select variant, count(*)::int sales, count(*) filter (where priced)::int as "pricedSales",
      coalesce(sum(amount_cents) filter (where priced), 0)::text cents
    from credited group by variant order by variant`;
  return { currency, variants: variants.map(row => ({ ...row, cents: Number(row.cents) })) };
}
