import { getSql } from "@/lib/db";

type Metrics = {
  comments: number;
  triggers: number;
  directs: number;
  publicReplies: number;
  recipients: number;
  returns: number;
  leads: number;
  qualified: number;
  withoutStage: number;
  sales: number;
  missingAmounts: number;
  revenue: { currency: string; cents: number }[];
};

// One row per native comment, then one per lead. The next touch is looked up
// across posts so an inbound message or stage transition has at most one owner.
export async function loadPostConversions(org: string, id: string) {
  const [row] = await getSql()<Metrics[]>`
 with linked as (
   select r.id,r.organization_id,r.connection_key,t->>'instagramId' post_id
   from marketing_social_post p
   join instagram_automation r on r.organization_id=p.organization_id and
     (r.social_post_id=p.id::text or r.id::text=p.document->'instagramAutomation'->>'ruleId')
     and r.connection_key='zernio:'||(p.document->'instagramAutomation'->>'accountId')
   cross join lateral jsonb_array_elements(p.targets) t
   where p.organization_id=${org} and p.id=${id}::uuid and not p.simulation
     and p.instagram_status='bound' and t->>'status'='published'
     and t->>'accountId'=p.document->'instagramAutomation'->>'accountId'
     and t->>'instagramId' ~ '^[0-9]{1,40}$' and (r.post_id=t->>'instagramId' or (r.settings->'postIds') ? (t->>'instagramId'))
 ), events as (
   select e.id,e.organization_id,e.connection_key,e.lead_id,e.received_at,e.direct_sent_at,e.direct_recipient_id,
      e.public_status,exists(select 1 from linked r where r.id=e.automation_id) as triggered
   from instagram_automation_event e
   where e.organization_id=${org} and e.kind='comment' and e.comment_deleted_at is null
     and exists(select 1 from linked r where r.connection_key=e.connection_key and r.post_id=e.post_id)
 ), responses as (
   select distinct e.direct_recipient_id from events e
   join contact c on c.organization_id=e.organization_id and c.channel='instagram' and c.wa_identity='ig:'||e.direct_recipient_id
   join conversation cv on cv.organization_id=c.organization_id and cv.contact_id=c.id and cv.channel='instagram'
     and not cv.is_test and not cv.crm_confidential
   where e.triggered and e.direct_sent_at is not null and exists(
     select from message m where m.organization_id=e.organization_id and m.conversation_id=cv.id and m.direction='in'
       and coalesce(m.wa_timestamp,m.created_at)>=e.direct_sent_at at time zone 'UTC'
       and coalesce(m.wa_timestamp,m.created_at)<(least(e.direct_sent_at+interval '7 days',(
         select min(n.direct_sent_at) from instagram_automation_event n
         where n.organization_id=e.organization_id and n.kind='comment' and n.connection_key=e.connection_key
           and n.direct_recipient_id=e.direct_recipient_id and (n.direct_sent_at,n.id)>(e.direct_sent_at,e.id)
       )) at time zone 'UTC')
   )
 ), touches as (
   select e.lead_id,e.received_at at time zone 'UTC' as starts,
      least(e.received_at+interval '30 days',(
        select min(n.received_at) from instagram_automation_event n
        where n.organization_id=e.organization_id and n.lead_id=e.lead_id and n.kind='comment'
          and (n.received_at,n.id)>(e.received_at,e.id)
      )) at time zone 'UTC' as ends
   from events e where e.triggered and e.lead_id is not null
 ), deals as (
   select distinct l.id,l.amount_cents,l.currency,f.qualified_stage,
      s.kind='won' and exists(select from touches w where w.lead_id=l.id and milestones.won_at>=w.starts and milestones.won_at<w.ends) as won,
      exists(select from touches w where w.lead_id=l.id and milestones.qualified_at>=w.starts and milestones.qualified_at<w.ends) as qualified
   from (select distinct lead_id from touches) t
   join lead l on l.organization_id=${org} and l.id=t.lead_id and l.removed_from_funnel_at is null
   join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
   join sales_funnel f on f.organization_id=l.organization_id and f.id=s.funnel_id
   cross join lateral (
     select min(h.occurred_at) filter(where h.to_stage_kind='won') won_at,
        min(h.occurred_at) filter(where h.to_stage_id=f.qualified_stage) qualified_at
     from lead_stage_event h where h.organization_id=l.organization_id and h.lead_id=l.id
   ) milestones
   where not exists(select from conversation cv where cv.organization_id=l.organization_id and cv.contact_id=l.contact_id and (cv.is_test or cv.crm_confidential))
 ), amounts as (
   select currency,sum(amount_cents)::float8 as cents from deals
   where won and amount_cents is not null and currency ~ '^[A-Z]{3}$' group by currency
 )
 select (select count(*)::int from events) comments,
   (select count(*)::int from events where triggered) triggers,
   (select count(*)::int from events where triggered and direct_sent_at is not null) directs,
   (select count(*)::int from events where triggered and public_status='sent') "publicReplies",
   (select count(distinct direct_recipient_id)::int from events where triggered and direct_sent_at is not null) recipients,
   (select count(*)::int from responses) as "returns",
   count(*)::int leads,count(*) filter(where qualified)::int qualified,
   count(*) filter(where qualified_stage is null)::int "withoutStage",
   count(*) filter(where won)::int sales,
   count(*) filter(where won and (amount_cents is null or currency is null or currency !~ '^[A-Z]{3}$'))::int "missingAmounts",
   coalesce((select jsonb_agg(to_jsonb(a) order by currency) from amounts a),'[]'::jsonb) revenue
 from deals having exists(select from linked)`;
  return row ?? null;
}
