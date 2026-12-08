import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { contactScope, conversationScope } from "@/server/access/scope";
import { recoveryReport } from "@/server/my-day/recovery";
import type { ResolvedPeriod } from "./period";

type StageAge = {stageId:string;stage:string;funnel:string;total:number;medianDays:number;p90Days:number};
type PendingLead = {id:string;name:string;stage:string;kind:"overdue"|"unscheduled";days:number};
type AiPeriod = {received:number;applied:number;dismissed:number};
type SuggestionRow = { id:string;name:string;stage:string;state:"pending"|"applied"|"dismissed";date:string };
export type PipelineInsightsDto = {
  recovery?: Awaited<ReturnType<typeof recoveryReport>>;
  snapshot:{total:number;overdue:number;unscheduled:number;stages:StageAge[];records:PendingLead[]};
  ai:{current:AiPeriod;previous:AiPeriod;pending:number;series:{week:string;received:number;applied:number;dismissed:number}[];
    records:SuggestionRow[]};
};

export async function pipelineInsights(session:SessionContext,period:ResolvedPeriod,selected:string[]):Promise<PipelineInsightsDto|null> {
  if (!canUseModule(session,"pipeline")) return null;
  const org=session.organizationId;
  const scope=contactScope(session,"ct");
  const chatScope=conversationScope(session,"cv");
  const funnelFilter=selected.length ? sql`and f.id in (${sql.join(selected.map(id=>sql`${id}`),sql`,`)})` : sql``;
  const [row]=await getDb().execute<{result:PipelineInsightsDto}>(sql`
    with visible as (
      select l.id,l.stage_id,l.contact_id,l.created_at,l.next_due,l.next_action,l.removed_from_funnel_at,
        ct.name,ct.archived_at,s.name as stage,s.kind,f.name as funnel,f.id as funnel_id
      from lead l join contact ct on ct.id=l.contact_id and ct.organization_id=l.organization_id
      join pipeline_stage s on s.id=l.stage_id and s.organization_id=l.organization_id
      join sales_funnel f on f.id=s.funnel_id and f.organization_id=s.organization_id
      where l.organization_id=${org} ${funnelFilter} ${scope ? sql`and ${scope}` : sql``}
        and (not exists(select 1 from conversation a where a.contact_id=l.contact_id and a.organization_id=l.organization_id and a.is_test)
          or exists(select 1 from conversation a where a.contact_id=l.contact_id and a.organization_id=l.organization_id and not a.is_test))
    ), active as (
      select v.*,greatest(0,floor(extract(epoch from ((now() at time zone 'UTC')-coalesce(e.entered,v.created_at)))/86400))::int days,
        case when v.next_due < (now() at time zone 'UTC') and nullif(btrim(v.next_action),'') is not null then 'overdue'
          when v.next_due is null or nullif(btrim(v.next_action),'') is null then 'unscheduled' end as followup
      from visible v left join lateral (
        select max(h.occurred_at) entered from lead_stage_event h where h.organization_id=${org} and h.lead_id=v.id and h.to_stage_id=v.stage_id
      ) e on true
      where v.kind='open' and v.archived_at is null and v.removed_from_funnel_at is null
    ), age as (
      select stage_id as "stageId",stage,funnel,count(*)::int total,
        percentile_disc(0.5) within group(order by days) "medianDays",
        percentile_disc(0.9) within group(order by days) "p90Days" from active group by stage_id,stage,funnel
    ), ai as (
      select a.*,v.name,coalesce(t.name,v.stage) as stage,
        (a.state='pending' and v.stage_id=a.from_stage and v.archived_at is null and v.removed_from_funnel_at is null
          and f.ai_mode='suggest' and t.funnel_id=f.id and t.kind='open' and t.position>s.position
          and f.ai_rules @> jsonb_build_array(jsonb_build_object('stageId',t.id))) as outstanding
      from funnel_ai_suggestion a join visible v on v.id=a.lead_id
      join conversation cv on cv.id=a.conversation_id and cv.organization_id=a.organization_id and not cv.is_test
      join pipeline_stage s on s.id=v.stage_id and s.organization_id=a.organization_id
      join sales_funnel f on f.id=v.funnel_id and f.organization_id=a.organization_id
      left join pipeline_stage t on t.id=a.to_stage and t.organization_id=a.organization_id
      where a.organization_id=${org} ${chatScope ? sql`and ${chatScope}` : sql``}
      and (a.created_at>=${period.previousStart.toISOString()}::timestamptz or a.state='pending')
    ), windows as (
      select 'current' as key,${period.start.toISOString()}::timestamptz as start_at,${period.end.toISOString()}::timestamptz as end_at
      union all select 'previous',${period.previousStart.toISOString()}::timestamptz,${period.previousEnd.toISOString()}::timestamptz
    ), metrics as (
      select w.key,jsonb_build_object('received',count(a.id)::int,
        'applied',count(a.id) filter(where a.state='applied' and a.reviewed_at<w.end_at)::int,
        'dismissed',count(a.id) filter(where a.state='dismissed' and a.reviewed_at<w.end_at)::int) as value
      from windows w left join ai a on a.created_at>=w.start_at and a.created_at<w.end_at group by w.key
    ), weekly as (
      select to_char(date_trunc('week',a.created_at at time zone ${period.timezone}),'YYYY-MM-DD') week,
        count(*)::int received,count(*) filter(where a.state='applied' and a.reviewed_at<w.end_at)::int applied,
        count(*) filter(where a.state='dismissed' and a.reviewed_at<w.end_at)::int dismissed
      from ai a join windows w on w.key='current' and a.created_at>=w.start_at and a.created_at<w.end_at group by 1
    ) select jsonb_build_object(
      'snapshot',jsonb_build_object(
        'total',(select count(*)::int from active),
        'overdue',(select count(*)::int from active where followup='overdue'),
        'unscheduled',(select count(*)::int from active where followup='unscheduled'),
        'stages',coalesce((select jsonb_agg(age order by funnel, "p90Days" desc, stage) from age),'[]'::jsonb),
        'records',coalesce((select jsonb_agg(r) from (
          select id,name,stage,followup as kind,days from active where followup is not null
          order by followup,days desc,id limit 50) r),'[]'::jsonb)),
      'ai',jsonb_build_object(
        'current',(select value from metrics where key='current'),
        'previous',(select value from metrics where key='previous'),
        'pending',(select count(*)::int from ai where outstanding),
        'series',coalesce((select jsonb_agg(weekly order by week) from weekly),'[]'::jsonb),
        'records',coalesce((select jsonb_agg(r) from (
          select a.lead_id as id,a.name,a.stage,a.state,to_char(a.created_at at time zone ${period.timezone},'YYYY-MM-DD') date
          from ai a join windows w on w.key='current'
          where (a.created_at>=w.start_at and a.created_at<w.end_at and a.reviewed_at<w.end_at) or a.outstanding
          order by a.outstanding desc,a.created_at desc,a.id limit 40) r),'[]'::jsonb))
    ) result
  `);
  return row ? {...row.result,recovery:await recoveryReport(session,period,selected)} : null;
}
