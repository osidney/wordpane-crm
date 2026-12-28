import { attemptMetrics } from "./attempt-review";
import { getSql } from "@/lib/db";

/**
 * As empresas são únicas em cada recorte. Os resultados pertencem à negociação e à
 * sua busca de origem, inclusive após retirada da empresa. Agregar separadamente
 * evita multiplicar empresas, reuniões e recebimentos pelos serviços e fontes.
 */
export async function companyReport(org: string, finance = true) {
  const sql = getSql();
  const rows = await sql`with searches as (
      select s.id,regexp_replace(trim(s.spec->>'service'),'[[:space:]]+',' ','g') service,s.spec->>'query' query,s.spec->>'location' location,s.created_at,
        case when count(j.id)>0 and count(j.cost_usd)=count(j.id) then sum(j.cost_usd) end cost
      from prospect_search s left join prospect_search_source j on j.search_id=s.id
      where s.organization_id=${org} group by s.id
    ), touches as (
      select d.company_id,d.search_id,s.service,nullif(d.sources[1],'') source,d.removed_at is null active,
        row_number() over(partition by d.company_id order by d.found_at,d.search_id) as position
      from prospect_discovery d join searches s on s.id=d.search_id where d.organization_id=${org}
    ), prospects as (
      select p.id,p.status,p.contact_id,p.lead_id,p.converted_at from prospect_company p
      where p.organization_id=${org}
    ), deals as (
      select d.company_id,d.contact_id,d.lead_id,d.converted_at,d.search_id,regexp_replace(trim(d.service),'[[:space:]]+',' ','g') service,t.source
      from prospect_deal d join prospects p on p.id=d.company_id
      left join touches t on t.company_id=p.id and t.search_id=d.search_id
      where d.organization_id=${org}
      union all
      -- Importações anteriores sem atribuição explícita mantêm o primeiro toque.
      select p.id,p.contact_id,p.lead_id,p.converted_at,t.search_id,t.service,t.source
      from prospects p join touches t on t.company_id=p.id and t.position=1
      where p.converted_at is not null and not exists (
        select 1 from prospect_deal d where d.organization_id=${org} and d.company_id=p.id
          and (d.lead_id=p.lead_id or p.lead_id is null))
    ), source_searches as (
      select j.search_id,j.source from prospect_search_source j join searches s on s.id=j.search_id
      union select search_id,source from touches where source is not null
    ), services as (
      select lower(service) key,min(service) name from (
        select service from searches union all select service from deals
      ) service_names where service is not null group by lower(service)
    ), groups as (
      select 'search' kind,id::text key,id::text "searchId",service,query,location,created_at,1::int search_count,cost from searches
      union all select 'service',g.key,null,g.name,null,null,max(s.created_at),count(s.id)::int,
        case when count(s.cost)=count(s.id) then sum(s.cost) end
      from services g left join searches s on lower(s.service)=g.key group by g.key,g.name
      union all select 'source',t.source,null,null,null,null,max(s.created_at),count(*)::int,
        case when count(j.cost_usd)=count(*) then sum(j.cost_usd) end
      from source_searches t join searches s on s.id=t.search_id
      left join prospect_search_source j on j.search_id=s.id and j.source=t.source group by t.source
      union all select 'total','',null,null,null,null,max(created_at),count(*)::int,case when count(cost)=count(*) then sum(cost) end from searches
    ), membership as (
      select 'search' kind,search_id::text key,company_id,active from touches
      union all select 'service',lower(service),company_id,bool_or(active) from touches group by lower(service),company_id
      union all select 'source',source,company_id,bool_or(active) from touches where source is not null group by source,company_id
      union all select 'total','',company_id,bool_or(active) from touches group by company_id
    ), companies as (
      select m.kind,m.key,count(*)::int found,count(*) filter(where m.active)::int listed,
        count(*) filter(where m.active and p.status='new')::int fresh,
        count(*) filter(where m.active and p.status='qualified')::int qualified,
        count(*) filter(where m.active and p.status='discarded')::int discarded
      from membership m join prospects p on p.id=m.company_id group by m.kind,m.key
    ), booked as (
      -- Sem cartão, uma reunião do contato pertence apenas à última conversão anterior.
      select distinct on (b.id) b.id booking_id,d.company_id,d.lead_id from deals d
      join booking b on b.organization_id=${org} and (b.lead_id=d.lead_id or (b.lead_id is null and b.contact_id=d.contact_id))
        and b.created_at>=d.converted_at
      where b.kind='session' and not b.is_test and b.status<>'cancelada'
      order by b.id,d.converted_at desc,d.company_id,d.lead_id
    ), meetings as (
      select company_id,lead_id,count(*) n from booked group by company_id,lead_id
    ), outcomes as materialized (
      select d.search_id,d.service,d.source,m.n meetings,
        exists(select 1 from lead_stage_event e where e.organization_id=${org} and e.lead_id=d.lead_id
          and not e.approximate and e.to_stage_kind='won' and e.occurred_at>=d.converted_at) won,
        ${
          finance
            ? sql`(select sum(a.amount_cents) from asaas_charge a where a.organization_id=${org} and a.lead_id=d.lead_id
          and a.environment='production' and a.payment_status in ('RECEIVED','RECEIVED_IN_CASH') and a.created_at>=d.converted_at)`
            : sql`null::bigint`
        } as revenue
      from deals d left join meetings m on m.company_id=d.company_id and m.lead_id is not distinct from d.lead_id
    ), results as (
      select g.kind,g.key,count(*)::int converted,sum(o.meetings)::int meetings,
        count(*) filter(where o.won)::int won,sum(o.revenue)::float8 received
      from outcomes o cross join lateral (values
        ('search',o.search_id::text),('service',lower(o.service)),('source',o.source),('total','')
      ) as g(kind,key) where g.key is not null group by g.kind,g.key
    )
    select g.kind,g."searchId",coalesce(g.service,'') service,case when g.kind='source' then g.key end as source,
      g.query,g.location,g.created_at as "lastSearchAt",g.search_count as "searchCount",g.cost::float8 as "costUsd",
      coalesce(c.found,0) found,coalesce(c.listed,0) listed,coalesce(c.fresh,0) fresh,
      coalesce(c.qualified,0) qualified,coalesce(c.discarded,0) discarded,
      coalesce(r.converted,0) converted,coalesce(r.meetings,0) meetings,coalesce(r.won,0) won,
      case when ${finance} then coalesce(r.received,0) end "revenueCents",
      round(g.cost/nullif(c.found,0),4)::float8 "costPerCompanyUsd",
      round(g.cost/nullif(c.qualified,0),4)::float8 "costPerQualifiedUsd"
    from groups g left join companies c using(kind,key) left join results r using(kind,key)
    order by listed desc,g.created_at desc nulls last,g.key`;
  return {
    cadence: await cadenceReport(org),
    attempts: await attemptMetrics(org),
    total: rows.find((r) => r.kind === "total"),
    bySearch: rows.filter((r) => r.kind === "search"),
    byService: rows.filter((r) => r.kind === "service"),
    bySource: rows.filter((r) => r.kind === "source"),
  };
}
export async function cadenceReport(org: string) {
  return getSql()<
    {
      owner: string | null;
      name: string;
      total: number;
      open: number;
      late: number;
      done: number;
      answers: number;
      wins: number;
      revoked: number;
      discarded: number;
    }[]
  >`with plans as materialized (
    select c.cadence_owner as owner,crm_cadence_stop(c) as reason,
      (jsonb_path_query_first(c.cadence_steps,'$[*] ? (@.status == "planned")')->>'due')::timestamptz due
    from prospect_company c where c.organization_id=${org} and c.cadence_started_at is not null)
    select p.owner,coalesce(u.name,'Sem responsável') as name,count(*)::int total,
    count(*) filter(where reason is null and due is not null)::int as open,
    count(*) filter(where reason is null and due<now())::int late,
    count(*) filter(where reason is null and due is null)::int done,
    count(*) filter(where reason='Resposta recebida')::int answers,
    count(*) filter(where reason='Venda concluída')::int wins,
    count(*) filter(where reason='Permissão revogada')::int revoked,
    count(*) filter(where reason='Empresa descartada')::int discarded
    from plans p left join member m on m.id=p.owner and m.organization_id=${org}
    left join "user" u on u.id=m.user_id
    group by p.owner,u.name order by late desc,open desc,name,p.owner`;
}
