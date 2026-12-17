import {attemptMetrics} from "./attempt-review";
import { getSql } from "@/lib/db";

/** A primeira descoberta atribui os resultados comerciais mesmo se a empresa for retirada da busca depois. */
export async function companyReport(org: string) {
  const sql = getSql();
  const rows = await sql`with searches as (
      select s.id,s.spec->>'service' service,s.spec->>'query' query,s.spec->>'location' location,s.created_at,
        case when count(j.id)>0 and count(j.cost_usd)=count(j.id) then sum(j.cost_usd) end cost
      from prospect_search s left join prospect_search_source j on j.search_id=s.id
      where s.organization_id=${org} group by s.id
    ), groups as (
      select 'search' kind,id::text key,id::text "searchId",service,query,location,created_at,1::int search_count,cost from searches
      union all select 'service',lower(service),null,min(service),null,null,max(created_at),count(*)::int,case when count(cost)=count(*) then sum(cost) end
      from searches group by lower(service)
      union all select 'total','',null,null,null,null,max(created_at),count(*)::int,case when count(cost)=count(*) then sum(cost) end from searches
    ), touches as (
      select d.company_id,d.search_id,s.service,d.removed_at is null active,
        row_number() over(partition by d.company_id order by d.found_at,d.search_id) as position
      from prospect_discovery d join searches s on s.id=d.search_id where d.organization_id=${org}
    ), membership as (
      select 'search' kind,search_id::text key,company_id,position=1 first_touch,active from touches
      union all select 'service',lower(service),company_id,bool_or(position=1),bool_or(active) from touches group by lower(service),company_id
      union all select 'total','',company_id,true,bool_or(active) from touches group by company_id
    ), prospects as (
      select p.id,p.organization_id,p.status,p.contact_id,p.lead_id,p.converted_at from prospect_company p where p.organization_id=${org} and exists(select 1 from touches t where t.company_id=p.id)
    ), booked as (
      select distinct on (b.id) b.id booking_id,p.id company_id from prospects p
      join booking b on b.organization_id=p.organization_id and (b.lead_id=p.lead_id or (b.lead_id is null and b.contact_id=p.contact_id))
        and b.created_at>=p.converted_at
      where b.kind='session' and not b.is_test and b.status<>'cancelada'
      order by b.id,p.converted_at desc,p.id
    ), meetings as (
      select company_id id,count(*) n from booked group by company_id
    ), outcomes as (
      select p.id,p.status,p.converted_at,meetings.n meetings,
        exists(select 1 from lead_stage_event e where e.organization_id=p.organization_id and e.lead_id=p.lead_id
          and not e.approximate and e.to_stage_kind='won' and e.occurred_at>=p.converted_at) won,
        (select coalesce(sum(a.amount_cents),0) from asaas_charge a where a.organization_id=p.organization_id and a.lead_id=p.lead_id
          and a.environment='production' and a.payment_status in ('RECEIVED','RECEIVED_IN_CASH') and a.created_at>=p.converted_at) revenue
      from prospects p left join meetings on meetings.id=p.id
    )
    select g.kind,g."searchId",g.service,g.query,g.location,g.created_at as "lastSearchAt",g.search_count as "searchCount",g.cost::float8 as "costUsd",
      count(m.company_id)::int found,count(m.company_id) filter(where m.active)::int listed,
      count(o.id) filter(where m.active and o.status='new')::int fresh,
      count(o.id) filter(where m.active and o.status='qualified')::int qualified,
      count(o.id) filter(where m.active and o.status='discarded')::int discarded,
      count(o.id) filter(where m.first_touch and o.converted_at is not null)::int converted,
      coalesce(sum(o.meetings) filter(where m.first_touch),0)::int meetings,
      count(o.id) filter(where m.first_touch and o.won)::int won,
      coalesce(sum(o.revenue) filter(where m.first_touch),0)::float8 "revenueCents",
      round(g.cost/nullif(count(m.company_id),0),4)::float8 "costPerCompanyUsd",
      round(g.cost/nullif(count(o.id) filter(where m.active and o.status='qualified'),0),4)::float8 "costPerQualifiedUsd"
    from groups g left join membership m on m.kind=g.kind and m.key=g.key left join outcomes o on o.id=m.company_id
    group by g.kind,g.key,g."searchId",g.service,g.query,g.location,g.created_at,g.search_count,g.cost
    order by listed desc,g.created_at desc,g.key`;
  const cadence = await cadenceReport(org);
  return {
    cadence,
    attempts:await attemptMetrics(org),
    total: rows.find((r) => r.kind === "total"),
    bySearch: rows.filter((r) => r.kind === "search"),
    byService: rows.filter((r) => r.kind === "service"),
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
