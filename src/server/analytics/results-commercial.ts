import { bucketsDelPeriodo, comparable, rate, type Comparable, type RateDto } from "@/lib/analytics";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { asaasEnabled } from "@/server/asaas/access";
import { proposalsEnabled } from "@/server/proposals/access";
import { prospectingEnabled } from "@/server/prospecting/access";
import type { ResolvedPeriod } from "./period";

const DRILL_LIMIT = 12;

export type CommercialRecord = { id: string; label: string };
type Outcome = { count: number; records: CommercialRecord[] };
type Group = {
  key: string;
  label: string;
  found: number;
  linked: number | null;
  won: number | null;
  records: CommercialRecord[];
};
type CountPoint = { bucket: string; value: number };

export type ProspectingResultsDto = {
  found: Comparable;
  linked: Comparable | null;
  won: Comparable | null;
  conversion: RateDto | null;
  costUsd: number | null;
  foundOverTime: CountPoint[];
  outcomes: { found: Outcome; linked: Outcome | null; won: Outcome | null };
  groups: { service: Group[]; source: Group[]; search: Group[] };
};

export type ProposalResultsDto = {
  sent: Comparable;
  accepted: Comparable;
  paid: number | null;
  acceptance: RateDto;
  medianDays: number | null;
  sentOverTime: CountPoint[];
  acceptanceOverTime: { bucket: string; sent: number; accepted: number }[];
  outcomes: { sent: Outcome; accepted: Outcome; paid: Outcome | null };
};

const counted = (values: Map<string, number>, period: ResolvedPeriod): CountPoint[] =>
  bucketsDelPeriodo(period.dto).map(bucket => ({ bucket, value: values.get(bucket) ?? 0 }));

const recordedPayment = ["RECEIVED", "RECEIVED_IN_CASH", "DUNNING_RECEIVED"];

export async function proposalResults(
  session: SessionContext,
  period: ResolvedPeriod,
): Promise<ProposalResultsDto | null> {
  const org = session.organizationId;
  if (!canUseModule(session, "results") || !canUseModule(session, "proposals") || !await proposalsEnabled(org)) {
    return null;
  }
  // Payment status belongs to the Financeiro permission. Its paid-at instant is
  // unavailable here, so only report the present status of the selected cohort.
  const showPaid = asaasEnabled() && canUseModule(session, "finance");
  const sql = getSql();
  const format = period.dto.granularity === "month" ? "YYYY-MM" : "YYYY-MM-DD";
  const [data] = await sql<{
    sent: number; priorSent: number; accepted: number; priorAccepted: number; paid: number; medianDays: number | null;
    points: { bucket: string; sent: number; accepted: number }[];
    sentRecords: CommercialRecord[]; acceptedRecords: CommercialRecord[]; paidRecords: CommercialRecord[];
  }[]>`
    with first_dispatch as (
      select p.id, p.title as label, p.accepted_at, coalesce(dispatch.earliest, f.proposal_sent_at) as sent_at
      from crm_proposal p
      left join crm_proposal_fulfillment f on f.organization_id=p.organization_id and f.proposal_id=p.id
      left join lateral (
        select min(coalesce(m.created_at at time zone 'UTC', d.started_at)) as earliest
        from crm_proposal_dispatch d
        left join message m on m.organization_id=d.organization_id and m.id=d.message_id
        where d.organization_id=p.organization_id and d.proposal_id=p.id and d.kind='proposal' and d.state='sent'
      ) dispatch on true
      where p.organization_id=${org}
        and (f.environment is null or f.environment='production')
        and (not exists(select 1 from conversation cv where cv.organization_id=p.organization_id and cv.contact_id=p.contact_id and cv.is_test)
          or exists(select 1 from conversation cv where cv.organization_id=p.organization_id and cv.contact_id=p.contact_id and not cv.is_test))
    ), tracked as (
      select p.*, p.sent_at>=${period.start.toISOString()}::timestamptz as current,
        coalesce(p.accepted_at>=p.sent_at and p.accepted_at < case
          when p.sent_at>=${period.start.toISOString()}::timestamptz then least(${period.end.toISOString()}::timestamptz,now()) else ${period.previousEnd.toISOString()}::timestamptz end,false) as accepted,
        ${showPaid ? sql`exists(select 1 from asaas_charge a where a.organization_id=${org} and a.id=p.id::text
          and a.environment='production' and a.payment_status=any(${sql.array(recordedPayment)}::text[]))` : sql`false`} as paid
      from first_dispatch p where p.sent_at>=${period.previousStart.toISOString()}::timestamptz and p.sent_at<least(${period.end.toISOString()}::timestamptz,now())
    ), daily as (
      select to_char(sent_at at time zone ${period.timezone},${format}) as bucket,
        count(*)::int as sent,count(*) filter(where accepted)::int as accepted
      from tracked where current group by 1
    )
    select count(*) filter(where current)::int as sent,count(*) filter(where not current)::int as "priorSent",
      count(*) filter(where current and accepted)::int as accepted,count(*) filter(where not current and accepted)::int as "priorAccepted",
      count(*) filter(where current and accepted and paid)::int as paid,
      percentile_cont(0.5) within group(order by (extract(epoch from accepted_at-sent_at)/86400)::float8)
        filter(where current and accepted) as "medianDays",
      coalesce((select jsonb_agg(to_jsonb(daily)) from daily),'[]') as points,
      coalesce((select jsonb_agg(sample) from (select id,label from tracked where current order by sent_at desc,id limit ${DRILL_LIMIT}) sample),'[]') as "sentRecords",
      coalesce((select jsonb_agg(sample) from (select id,label from tracked where current and accepted order by sent_at desc,id limit ${DRILL_LIMIT}) sample),'[]') as "acceptedRecords",
      coalesce((select jsonb_agg(sample) from (select id,label from tracked where current and accepted and paid order by sent_at desc,id limit ${DRILL_LIMIT}) sample),'[]') as "paidRecords"
    from tracked`;
  if (!data) throw new Error("Falha ao calcular indicadores das propostas.");
  const points = new Map(data.points.map(point => [point.bucket, point]));
  return {
    sent: comparable(data.sent, data.priorSent),
    accepted: comparable(data.accepted, data.priorAccepted),
    paid: showPaid ? data.paid : null,
    acceptance: rate(data.accepted, data.sent),
    medianDays: data.medianDays,
    sentOverTime: counted(new Map(data.points.map(point => [point.bucket, point.sent])), period),
    acceptanceOverTime: bucketsDelPeriodo(period.dto).map(bucket => points.get(bucket) ?? { bucket, sent: 0, accepted: 0 }),
    outcomes: {
      sent: {count: data.sent, records: data.sentRecords},
      accepted: {count: data.accepted, records: data.acceptedRecords},
      paid: showPaid ? {count: data.paid, records: data.paidRecords} : null,
    },
  };
}

export async function prospectingResults(
  session: SessionContext,
  period: ResolvedPeriod,
): Promise<ProspectingResultsDto | null> {
  const org = session.organizationId;
  if (!canUseModule(session, "results") || !canUseModule(session, "prospecting") || !await prospectingEnabled(org)) {
    return null;
  }
  const showLeadOutcomes = canUseModule(session, "pipeline");
  const sql = getSql();
  const format = period.dto.granularity === "month" ? "YYYY-MM" : "YYYY-MM-DD";
  const [data] = await sql<{
    found: number; priorFound: number; linked: number; priorLinked: number; won: number; priorWon: number;
    costUsd: number | null; points: CountPoint[];
    foundRecords: CommercialRecord[]; linkedRecords: CommercialRecord[]; wonRecords: CommercialRecord[];
    services: Group[]; sources: Group[]; searches: Group[];
  }[]>`
    with first_touches as (
      select distinct on(d.company_id) d.company_id,d.search_id,d.service,d.found_at,d.sources[1] as origin
      from prospect_discovery d
      where d.organization_id=${org} and d.found_at>=${period.previousStart.toISOString()}::timestamptz and d.found_at<least(${period.end.toISOString()}::timestamptz,now())
        and not exists(select 1 from prospect_discovery older where older.organization_id=d.organization_id and older.company_id=d.company_id and older.found_at<${period.previousStart.toISOString()}::timestamptz)
      order by d.company_id,d.found_at,d.search_id
    ), cohort as (
      select c.id,c.name as label,t.search_id,t.found_at,
        coalesce(nullif(btrim(t.service),''),'Sem serviço') as service,
        coalesce(nullif(btrim(s.spec->>'query'),''),'Busca sem termo') as query,
        case when nullif(btrim(t.origin),'') is not null then btrim(t.origin)
          when jsonb_typeof(s.spec->'sources')='array' then
          case when jsonb_array_length(s.spec->'sources')=1 then coalesce(s.spec->'sources'->>0,'unknown')
            when jsonb_array_length(s.spec->'sources')>1 then 'multiple' else 'unknown' end
          else 'unknown' end as source,
        t.found_at>=${period.start.toISOString()}::timestamptz as current,
        case when t.found_at>=${period.start.toISOString()}::timestamptz then least(${period.end.toISOString()}::timestamptz,now()) else ${period.previousEnd.toISOString()}::timestamptz end as cutoff,
        c.lead_id,c.converted_at
      from first_touches t
      join prospect_company c on c.organization_id=${org} and c.id=t.company_id
      join prospect_search s on s.organization_id=c.organization_id and s.id=t.search_id
    ), tracked as (
      -- A coorte continua sendo de empresas. Agregar os resultados antes de agrupar
      -- por origem evita contar várias vendas ou serviços da mesma empresa em dobro.
      select c.*,outcome.linked,outcome.won
      from cohort c cross join lateral (
        ${showLeadOutcomes ? sql`
          select count(*)>0 as linked,
            coalesce(bool_or(exists(
              select 1 from lead_stage_event e where e.organization_id=${org} and e.lead_id=deal.lead_id
                and not e.approximate and e.to_stage_kind='won'
                and (e.occurred_at at time zone 'UTC')>=deal.converted_at
                and (e.occurred_at at time zone 'UTC')<c.cutoff
            )),false) as won
          from (
            select d.lead_id,d.converted_at from prospect_deal d
              where d.organization_id=${org} and d.company_id=c.id
            union all
            select c.lead_id,c.converted_at where c.lead_id is not null and not exists(
              select 1 from prospect_deal d where d.organization_id=${org} and d.company_id=c.id and d.lead_id=c.lead_id
            )
          ) deal where deal.converted_at>=c.found_at and deal.converted_at<c.cutoff`
          : sql`select false as linked,false as won`}
      ) outcome
    ), dimensions as (
      select 'service' as kind, lower(service) as key, service as group_label, tracked.* from tracked where current
      union all select 'source',source,source,tracked.* from tracked where current
      union all select 'search',search_id::text,query,tracked.* from tracked where current
    ), group_totals as (
      select kind,key,min(group_label) as label,count(*)::int as found,
        count(*) filter(where linked)::int as linked,count(*) filter(where won)::int as won
      from dimensions group by kind,key
    ), top_groups as (
      select row_number() over(partition by kind order by found desc,label,key) as rank,* from group_totals
    ), group_details as (
      select g.kind,g.key,g.label,g.found,
        case when ${showLeadOutcomes} then g.linked end as linked,case when ${showLeadOutcomes} then g.won end as won,
        (select jsonb_agg(sample) from (
          select id,label from dimensions d where d.kind=g.kind and d.key=g.key order by found_at desc,id limit ${DRILL_LIMIT}
        ) sample) as records
      from top_groups g where rank<=8
    ), daily as (
      select to_char(found_at at time zone ${period.timezone},${format}) as bucket,count(*)::int as value
      from tracked where current group by 1
    ), search_spend as (
      select j.id,j.cost_usd from prospect_search s
      left join prospect_search_source j on j.search_id=s.id
      where s.organization_id=${org} and s.created_at>=${period.start.toISOString()}::timestamptz and s.created_at<least(${period.end.toISOString()}::timestamptz,now())
    )
    select count(*) filter(where current)::int as found,count(*) filter(where not current)::int as "priorFound",
      count(*) filter(where current and linked)::int as linked,count(*) filter(where not current and linked)::int as "priorLinked",
      count(*) filter(where current and won)::int as won,count(*) filter(where not current and won)::int as "priorWon",
      (select case when count(*)>0 and count(cost_usd)=count(*) then sum(cost_usd)::float8 end from search_spend) as "costUsd",
      coalesce((select jsonb_agg(to_jsonb(daily)) from daily),'[]') as points,
      coalesce((select jsonb_agg(sample) from (select id,label from tracked where current order by found_at desc,id limit ${DRILL_LIMIT}) sample),'[]') as "foundRecords",
      coalesce((select jsonb_agg(sample) from (select id,label from tracked where current and linked order by found_at desc,id limit ${DRILL_LIMIT}) sample),'[]') as "linkedRecords",
      coalesce((select jsonb_agg(sample) from (select id,label from tracked where current and won order by found_at desc,id limit ${DRILL_LIMIT}) sample),'[]') as "wonRecords",
      coalesce((select jsonb_agg(to_jsonb(g) - 'kind' order by g.found desc,g.label,g.key) from group_details g where g.kind='service'),'[]') as services,
      coalesce((select jsonb_agg(to_jsonb(g) - 'kind' order by g.found desc,g.label,g.key) from group_details g where g.kind='source'),'[]') as sources,
      coalesce((select jsonb_agg(to_jsonb(g) - 'kind' order by g.found desc,g.label,g.key) from group_details g where g.kind='search'),'[]') as searches
    from tracked`;
  if (!data) throw new Error("Falha ao calcular indicadores da prospecção.");
  return {
    found: comparable(data.found,data.priorFound),
    linked: showLeadOutcomes ? comparable(data.linked,data.priorLinked) : null,
    won: showLeadOutcomes ? comparable(data.won,data.priorWon) : null,
    conversion: showLeadOutcomes ? rate(data.linked,data.found) : null,
    costUsd: data.costUsd,
    foundOverTime: counted(new Map(data.points.map(point => [point.bucket, point.value])), period),
    outcomes: {
      found: {count: data.found,records: data.foundRecords},
      linked: showLeadOutcomes ? {count: data.linked,records: data.linkedRecords} : null,
      won: showLeadOutcomes ? {count: data.won,records: data.wonRecords} : null,
    },
    groups: {service: data.services,source: data.sources,search: data.searches},
  };
}
