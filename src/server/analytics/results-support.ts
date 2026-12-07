import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { bucketsDelPeriodo, comparable, rate, type Comparable, type RateDto } from "@/lib/analytics";
import type { Channel } from "@/lib/channels";
import { getSql } from "@/lib/db";
import { nativeVisibility } from "@/server/access/scope";
import { enabled as campaignsEnabled } from "@/server/campaigns/service";
import type { ResolvedPeriod } from "./period";

type SupportCounts = {
  conversations: number;
  answered: number;
  ai: number;
  median: number | null;
  p90: number | null;
};

type SupportSeries = { bucket: string; conversations: number; answered: number };
type SupportTime = { weekday: number; hour: number; count: number };
type RecentConversation = {
  id: string;
  name: string | null;
  channel: Channel;
  firstAt: string;
  seconds: number | null;
};

export type SupportBlockDto = {
  available: boolean;
  empty: boolean;
  conversations: Comparable;
  answered: Comparable;
  replyRate: RateDto;
  aiFirstResponses: number;
  responseSeconds: { median: number | null; p90: number | null; previousMedian: number | null; sample: number };
  series: SupportSeries[];
  channels: ({ channel: Channel } & SupportCounts)[];
  peakHours: SupportTime[];
  recent: RecentConversation[];
  timezone: string;
};

const emptySupportCounts: SupportCounts = { conversations: 0, answered: 0, ai: 0, median: null, p90: null };

export async function supportBlock(
  session: SessionContext,
  period: ResolvedPeriod,
  channel?: Channel
): Promise<SupportBlockDto> {
  const available = canUseModule(session, "inbox");
  const pg = getSql();
  const org = session.organizationId;
  const start = period.start.toISOString();
  const end = period.end.toISOString();
  const previousStart = period.previousStart.toISOString();
  const previousEnd = period.previousEnd.toISOString();
  const bucketFormat = period.dto.granularity === "day" ? "YYYY-MM-DD" : "YYYY-MM";
  const selectedChannel = channel ? pg`and c.channel = ${channel}` : pg``;
  const visibility = nativeVisibility(pg, session, "c");
  const [result] = available ? await pg<{
    current: SupportCounts | null;
    previous: SupportCounts | null;
    series: SupportSeries[];
    channels: SupportBlockDto["channels"];
    peakHours: SupportTime[];
    recent: RecentConversation[];
  }[]>`
    with inbound as materialized (
      select c.id, c.contact_id, c.channel, m.created_at,
        m.created_at >= ${start}::timestamp as current_period
      from message m
      join conversation c on c.id = m.conversation_id and c.organization_id = m.organization_id
      where m.organization_id = ${org} and m.direction = 'in' and not c.is_test
        and m.created_at >= ${previousStart}::timestamp and m.created_at < ${end}::timestamp
        and (m.created_at < ${previousEnd}::timestamp or m.created_at >= ${start}::timestamp)
        ${selectedChannel} ${visibility}
    ),
    first_inbound as (
      select id, contact_id, channel, current_period, min(created_at) as first_at
      from inbound group by id, contact_id, channel, current_period
    ),
    response as materialized (
      select i.*, r.origin,
        round(extract(epoch from r.created_at - i.first_at))::int as seconds
      from first_inbound i
      left join lateral (
        select m.created_at, m.origin
        from message m
        where m.organization_id = ${org} and m.conversation_id = i.id
          and m.direction = 'out' and m.type <> 'feedback_invite' and m.origin in ('ai', 'operator', 'manual') and m.status in ('sent', 'delivered', 'read')
          and m.created_at >= i.first_at and m.created_at < case
            when i.current_period then ${end}::timestamp else ${previousEnd}::timestamp end
          and not exists (
            select 1 from wa_campaign_job j
            where j.organization_id = m.organization_id and j.conversation_id = m.conversation_id and j.message_id = m.id
          )
        order by m.created_at, m.id limit 1
      ) r on true
    ),
    overview as (
      select current_period, count(*)::int as conversations, count(seconds)::int as answered,
        (count(*) filter (where origin = 'ai'))::int as ai,
        round(percentile_cont(0.5) within group (order by seconds))::int as median,
        percentile_disc(0.9) within group (order by seconds) as p90
      from response group by current_period
    ),
    timeline as (
      select to_char(first_at at time zone 'UTC' at time zone ${period.timezone}, ${bucketFormat}) as bucket,
        count(*)::int as conversations, count(seconds)::int as answered
      from response where current_period group by 1
    ),
    channel_stats as (
      select channel, count(*)::int as conversations, count(seconds)::int as answered,
        (count(*) filter (where origin = 'ai'))::int as ai,
        round(percentile_cont(0.5) within group (order by seconds))::int as median,
        percentile_disc(0.9) within group (order by seconds) as p90
      from response where current_period group by channel
    ),
    local_inbound as (
      select created_at at time zone 'UTC' at time zone ${period.timezone} as local_at
      from inbound where current_period
    ),
    peak_hours as (
      select extract(isodow from local_at)::int as weekday, extract(hour from local_at)::int as hour,
        count(*)::int as count
      from local_inbound group by 1, 2
    ),
    recent as (
      select r.id, p.name, r.channel, r.first_at at time zone 'UTC' as "firstAt", r.seconds
      from response r
      left join contact p on p.id = r.contact_id and p.organization_id = ${org}
      where r.current_period order by r.first_at desc, r.id limit 10
    )
    select (select to_jsonb(o) from overview o where o.current_period) as current,
      (select to_jsonb(o) from overview o where not o.current_period) as previous,
      coalesce((select jsonb_agg(t) from timeline t), '[]') as series,
      coalesce((select jsonb_agg(c order by c.conversations desc, c.channel) from channel_stats c), '[]') as channels,
      coalesce((select jsonb_agg(h) from peak_hours h), '[]') as "peakHours",
      coalesce((select jsonb_agg(r order by r."firstAt" desc, r.id) from recent r), '[]') as recent
  ` : [];

  const current = result?.current ?? emptySupportCounts;
  const previous = result?.previous ?? emptySupportCounts;
  const series = new Map(result?.series.map((row) => [row.bucket, row]));
  return {
    available,
    empty: current.conversations === 0 && previous.conversations === 0,
    conversations: comparable(current.conversations, previous.conversations),
    answered: comparable(current.answered, previous.answered),
    replyRate: rate(current.answered, current.conversations),
    aiFirstResponses: current.ai,
    responseSeconds: { median: current.median, p90: current.p90, previousMedian: previous.median, sample: current.answered },
    series: bucketsDelPeriodo(period.dto).map((bucket) => series.get(bucket) ?? { bucket, conversations: 0, answered: 0 }),
    channels: result?.channels ?? [],
    peakHours: result?.peakHours ?? [],
    recent: result?.recent ?? [],
    timezone: period.timezone,
  };
}

type CampaignCounts = { sent: number; contacts: number; replied: number };
type CampaignStatus = "read" | "delivered" | "sent" | "failed" | "uncertain";
type CampaignBreakdown = CampaignCounts & { id: string; name: string };
type VariantBreakdown = CampaignBreakdown & { variant: number };

export type CampaignsResultsDto = {
  empty: boolean;
  sent: Comparable;
  contacts: Comparable;
  replied: Comparable;
  replyRate: RateDto;
  status: { key: CampaignStatus; count: number }[];
  series: { bucket: string; sent: number }[];
  campaigns: (CampaignBreakdown & { replyRate: RateDto })[];
  variants: (VariantBreakdown & { replyRate: RateDto })[];
};

export async function campaignsResultsBlock(
  session: SessionContext,
  period: ResolvedPeriod
): Promise<CampaignsResultsDto | null> {
  const org = session.organizationId;
  if (!canUseModule(session, "campaigns") || !await campaignsEnabled(org)) return null;
  const pg = getSql();
  const start = period.start.toISOString();
  const end = period.end.toISOString();
  const previousStart = period.previousStart.toISOString();
  const previousEnd = period.previousEnd.toISOString();
  const bucketFormat = period.dto.granularity === "day" ? "YYYY-MM-DD" : "YYYY-MM";
  const [result] = await pg<{
    current: CampaignCounts | null;
    previous: CampaignCounts | null;
    status: CampaignsResultsDto["status"];
    series: CampaignsResultsDto["series"];
    campaigns: CampaignBreakdown[];
    variants: VariantBreakdown[];
  }[]>`
    with jobs as materialized (
      select j.campaign_id, c.name, j.phone, j.variant, j.sent, j.replied,
        coalesce(j.sent, j.claimed) as attempted_at,
        coalesce(j.sent, j.claimed) >= ${start}::timestamptz as current_period,
        case when m.status = 'failed' or j.state = 'failed' then 'failed'
          when m.status = 'read' then 'read'
          when m.status = 'delivered' then 'delivered'
          when j.sent is not null then 'sent'
          else 'uncertain'
        end as status
      from wa_campaign_job j
      join wa_campaign c on c.id = j.campaign_id and c.organization_id = j.organization_id
      left join message m on m.id = j.message_id and m.organization_id = j.organization_id
      where j.organization_id = ${org} and j.state in ('sent', 'failed', 'uncertain')
        and coalesce(j.sent, j.claimed) >= ${previousStart}::timestamptz
        and coalesce(j.sent, j.claimed) < ${end}::timestamptz
        and (coalesce(j.sent, j.claimed) < ${previousEnd}::timestamptz or
          coalesce(j.sent, j.claimed) >= ${start}::timestamptz)
    ),
    attributed as (
      select *, sent is not null and replied >= sent and replied < case when current_period
        then ${end}::timestamptz else ${previousEnd}::timestamptz end as has_reply
      from jobs
    ),
    overview as (
      select current_period, count(sent)::int as sent,
        (count(distinct phone) filter (where sent is not null))::int as contacts,
        (count(distinct phone) filter (where has_reply))::int as replied
      from attributed group by current_period
    ),
    campaign_stats as (
      select campaign_id as id, name, count(sent)::int as sent,
        (count(distinct phone) filter (where sent is not null))::int as contacts,
        (count(distinct phone) filter (where has_reply))::int as replied
      from attributed where current_period group by campaign_id, name
      order by sent desc, name, id limit 12
    ),
    variant_stats as (
      select j.campaign_id as id, j.name, j.variant, count(j.sent)::int as sent,
        (count(distinct j.phone) filter (where j.sent is not null))::int as contacts,
        (count(distinct j.phone) filter (where j.has_reply))::int as replied
      from attributed j join campaign_stats c on c.id = j.campaign_id
      where j.current_period group by j.campaign_id, j.name, j.variant
    ),
    by_status as (
      select status as key, count(*)::int as count from jobs where current_period group by status
    ),
    timeline as (
      select to_char(attempted_at at time zone ${period.timezone}, ${bucketFormat}) as bucket, count(sent)::int as sent
      from jobs where current_period group by 1
    )
    select (select to_jsonb(o) from overview o where o.current_period) as current,
      (select to_jsonb(o) from overview o where not o.current_period) as previous,
      coalesce((select jsonb_agg(s) from by_status s), '[]') as status,
      coalesce((select jsonb_agg(t) from timeline t), '[]') as series,
      coalesce((select jsonb_agg(c order by c.sent desc, c.name, c.id) from campaign_stats c), '[]') as campaigns,
      coalesce((select jsonb_agg(v order by v.name, v.id, v.variant) from variant_stats v), '[]') as variants
  `;
  const current = result?.current ?? { sent: 0, contacts: 0, replied: 0 };
  const previous = result?.previous ?? { sent: 0, contacts: 0, replied: 0 };
  const series = new Map(result?.series.map((row) => [row.bucket, row]));
  return {
    empty: !result?.current && !result?.previous,
    sent: comparable(current.sent, previous.sent),
    contacts: comparable(current.contacts, previous.contacts),
    replied: comparable(current.replied, previous.replied),
    replyRate: rate(current.replied, current.contacts),
    status: result?.status ?? [],
    series: bucketsDelPeriodo(period.dto).map((bucket) => series.get(bucket) ?? { bucket, sent: 0 }),
    campaigns: (result?.campaigns ?? []).map((row) => ({ ...row, replyRate: rate(row.replied, row.contacts) })),
    variants: (result?.variants ?? []).map((row) => ({ ...row, replyRate: rate(row.replied, row.contacts) })),
  };
}
