import { getSql } from "@/lib/db";
import { businessTimezone } from "@/server/analytics/period";
import type { MarketingReport, Provider } from "@/lib/marketing";
import { buildReport, type Deal, type MediaRow, offset } from "./report";

async function cohort(
  org: string,
  start: string,
  end: string,
  tz: string,
  currency: string,
  contact?: string,
  visibleOnly = false,
) {
  const db = getSql();
  return db<
    Deal[]
  >`select l.id,l.contact_id,c.name,l.ad_origin,ref.source_id,v.conversation_id,v.conversations,
 to_char((l.created_at at time zone 'UTC' at time zone ${tz}),'YYYY-MM-DD') as day,
 extract(hour from (l.created_at at time zone 'UTC' at time zone ${tz}))::int as hour,
 s.kind='won' as won,
 (s.id=f.qualified_stage or exists(select 1 from lead_stage_event e where e.organization_id=l.organization_id and e.lead_id=l.id and e.to_stage_id=f.qualified_stage)) is true as qualified,
 case when l.currency=${currency} then l.amount_cents::float8/100 end as amount,
 (select coalesce(sum(a.amount_cents),0)::float8/100 from asaas_charge a where a.organization_id=l.organization_id and a.lead_id=l.id and a.environment='production' and ${currency}::text='BRL' and a.payment_status in ('RECEIVED','RECEIVED_IN_CASH','DUNNING_RECEIVED')
 ${visibleOnly ? db`and a.create_state='ready' and exists(select from conversation cv where cv.organization_id=l.organization_id and cv.id=a.conversation_id and cv.contact_id=l.contact_id and not cv.is_test and not cv.crm_confidential)` : db``}) as paid,
 (select count(*)::int from crm_proposal p where p.organization_id=l.organization_id and p.lead_id=l.id and p.contact_id=l.contact_id and p.created_at>=l.created_at and p.status in ('published','accepted')) as proposals
 from lead l
 join contact c on c.id=l.contact_id and c.organization_id=l.organization_id
 join pipeline_stage s on s.id=l.stage_id and s.organization_id=l.organization_id
 join sales_funnel f on f.id=s.funnel_id and f.organization_id=l.organization_id
 left join lateral (
  select (array_agg(cv.id order by cv.last_message_at desc nulls last,cv.id))[1] as conversation_id,count(*)::int as conversations
  from conversation cv where cv.organization_id=l.organization_id and cv.contact_id=l.contact_id and not cv.is_test and not cv.crm_confidential
 ) v on true
 left join lateral (
  select a.source_id from ad_attribution a join conversation cv on cv.id=a.conversation_id and cv.organization_id=a.organization_id and cv.contact_id=a.contact_id
  where a.organization_id=l.organization_id and a.contact_id=l.contact_id and not cv.is_test and not cv.crm_confidential
   and a.created_at<=l.created_at+interval '5 minutes' and lower(a.source_type)='ad'
  order by a.created_at,a.id limit 1
 ) ref on true
 where l.organization_id=${org} and l.removed_from_funnel_at is null
 and ${
   contact
     ? db`l.contact_id=${contact}`
     : db`l.created_at >= (${start}::date::timestamp at time zone ${tz} at time zone 'UTC')
 and l.created_at < ((${end}::date+1)::timestamp at time zone ${tz} at time zone 'UTC')`
 }
 ${visibleOnly ? db`and c.archived_at is null and c.wa_identity !~ '@g[.]us$' and not exists(select from conversation cv where cv.contact_id=l.contact_id and cv.organization_id=l.organization_id and (cv.is_test or cv.crm_confidential))` : db``}
 and (v.conversations>0 or not exists(select 1 from conversation cv where cv.contact_id=l.contact_id and cv.organization_id=l.organization_id))
 order by l.created_at desc,l.id`;
}
async function media(
  org: string,
  start: string,
  end: string,
  currency: string,
) {
  return getSql()<
    MediaRow[]
  >`select d.provider,d.account_id,d.day::text as day,d.campaign_id,d.campaign_name,d.ad_id,d.ad_name,d.status,d.ad_group_id,d.ad_group_name,d.audience_name,
 d.creative_url,d.preview_url,d.spend::float8 as spend,d.clicks::float8 as clicks,d.impressions::float8 as impressions
 from marketing_daily d join marketing_account a using(organization_id,provider,account_id)
 where d.organization_id=${org} and a.enabled and a.currency=${currency}
 and d.day between ${start}::date and ${end}::date order by d.day desc,d.provider,d.account_id,d.campaign_id,d.ad_id`;
}
export async function getMarketingReport(
  org: string,
  days = 30,
  currency = "BRL",
  yesterday = false,
  endDay?: string,
  provider?: Provider,
  accountId?: string,
  visibleOnly = false,
  allLeads = false,
): Promise<MarketingReport> {
  if (!Number.isInteger(days) || days < 1 || days > 366)
    throw new Error("Período inválido.");
  const tz = await businessTimezone(org);
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: tz }).format(
    new Date(),
  );
  const end = offset(endDay ?? today, !endDay && yesterday ? -1 : 0),
    start = offset(end, 1 - days),
    from = offset(start, -days);
  const [rows, deals, accounts] = await Promise.all([
    media(org, from, end, currency),
    cohort(org, from, end, tz, currency, undefined, visibleOnly),
    getSql()`select name,provider,account_id,timezone,sync_error is not null as failure,synced_at is null or synced_at<now()-interval '1 day' as stale from marketing_account where organization_id=${org} and enabled and currency=${currency}`,
  ]);
  const report = buildReport(
    rows,
    deals,
    start,
    end,
    currency,
    provider,
    accountId,
    allLeads ? Infinity : 250,
  );
  for (const a of accounts) {
    if (
      (provider && a.provider !== provider) ||
      (accountId && a.account_id !== accountId)
    )
      continue;
    if (
      a.failure ||
      a.stale ||
      !rows.some(
        (r) => r.account_id === a.account_id && r.provider === a.provider,
      )
    )
      report.comparable = false;
    if (a.failure || a.stale)
      report.alerts.unshift(
        a.name +
          (a.failure
            ? " com erro de sincronização. Revise a conexão."
            : " sem atualização nas últimas 24 horas."),
      );
    if (a.timezone !== tz)
      report.alerts.push(
        a.name + " usa " + a.timezone + ". Dias do CRM em " + tz + ".",
      );
  }
  report.timeZone = tz;
  return report;
}
export function getMarketing(
  org: string,
  days: number,
  provider?: Provider,
  accountId?: string,
  endDay?: string,
  currency = "BRL",
) {
  return getMarketingReport(
    org,
    days,
    currency,
    false,
    endDay,
    provider,
    accountId,
  );
}
export async function getMarketingOrigin(org: string, contactId: string) {
  if (!contactId) return null;
  const [deal] = await cohort(org, "", "", "UTC", "BRL", contactId);
  if (
    !deal ||
    (!deal.source_id &&
      !deal.ad_origin?.utm_campaign &&
      !deal.ad_origin?.utm_content)
  )
    return null;
  const ids = [
    deal.source_id,
    deal.ad_origin?.utm_content,
    deal.ad_origin?.utm_campaign,
  ].filter((x): x is string => !!x);
  const rows = await getSql()<
    MediaRow[]
  >`select distinct on(d.provider,d.account_id,d.campaign_id,d.ad_id)
 d.provider,d.account_id,d.campaign_id,d.campaign_name,d.ad_id,d.ad_name,d.status,${deal.day}::text as day,0 as spend,0 as clicks,0 as impressions
 from marketing_daily d join marketing_account a using(organization_id,provider,account_id)
 where d.organization_id=${org} and a.enabled and (d.campaign_id=any(${ids}::text[]) or d.ad_id=any(${ids}::text[]))
 order by d.provider,d.account_id,d.campaign_id,d.ad_id,d.day desc`;
  const match = buildReport(rows, [deal], deal.day, deal.day, "BRL").leads[0];
  return match
    ? { campaign: match.campaign, ad: match.ad, provider: match.provider }
    : null;
}
export const getContactOrigin = getMarketingOrigin;
