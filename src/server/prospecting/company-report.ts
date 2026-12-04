import { getSql } from "@/lib/db";

/** Empresas são únicas por serviço. Reuniões, vendas e recebimentos são atribuídos à primeira busca que descobriu a empresa. */
export async function companyReport(org: string) {
  const sql = getSql();
  const rows = await sql`with searches as (
      select s.id,s.spec->>'service' service,s.spec->>'query' query,
        case when count(j.id)>0 and count(j.cost_usd)=count(j.id) then sum(j.cost_usd) end cost
      from prospect_search s left join prospect_search_source j on j.search_id=s.id
      where s.organization_id=${org} group by s.id
    ), groups as (
      select 'search' kind,id::text key,id::text "searchId",service,query,cost from searches
      union all select 'service',lower(service),null,min(service),null,case when count(cost)=count(*) then sum(cost) end
      from searches group by lower(service)
    ), touches as (
      select d.company_id,d.search_id,s.service,row_number() over(partition by d.company_id order by d.found_at,d.search_id) as position
      from prospect_discovery d join searches s on s.id=d.search_id where d.organization_id=${org}
    ), membership as (
      select 'search' kind,search_id::text key,company_id,position=1 first_touch from touches
      union all select 'service',lower(service),company_id,bool_or(position=1) from touches group by lower(service),company_id
    ), outcomes as (
      select p.id,p.status,p.converted_at,
        (select count(*) from booking b where b.organization_id=p.organization_id and b.contact_id=p.contact_id and
          b.kind='session' and not b.is_test and b.status<>'cancelada' and b.created_at>=p.converted_at) meetings,
        exists(select 1 from lead_stage_event e where e.organization_id=p.organization_id and e.lead_id=p.lead_id
          and not e.approximate and e.to_stage_kind='won' and e.occurred_at>=p.converted_at) won,
        (select coalesce(sum(a.amount_cents),0) from asaas_charge a where a.organization_id=p.organization_id and a.lead_id=p.lead_id
          and a.environment='production' and a.payment_status in ('RECEIVED','RECEIVED_IN_CASH') and a.created_at>=p.converted_at) revenue
      from prospect_company p where organization_id=${org}
    )
    select g.kind,g."searchId",g.service,g.query,g.cost::float8 as "costUsd",
      count(m.company_id)::int found,count(o.id) filter(where o.status='qualified')::int qualified,
      count(o.id) filter(where m.first_touch and o.converted_at is not null)::int converted,
      coalesce(sum(o.meetings) filter(where m.first_touch),0)::int meetings,
      count(o.id) filter(where m.first_touch and o.won)::int won,
      coalesce(sum(o.revenue) filter(where m.first_touch),0)::float8 "revenueCents",
      round(g.cost/nullif(count(m.company_id),0),4)::float8 "costPerCompanyUsd",
      round(g.cost/nullif(count(o.id) filter(where o.status='qualified'),0),4)::float8 "costPerQualifiedUsd"
    from groups g left join membership m on m.kind=g.kind and m.key=g.key left join outcomes o on o.id=m.company_id
    group by g.kind,g.key,g."searchId",g.service,g.query,g.cost order by found desc,g.service,g."searchId"`;
  return {
    bySearch: rows.filter((r) => r.kind === "search"),
    byService: rows.filter((r) => r.kind === "service"),
  };
}
