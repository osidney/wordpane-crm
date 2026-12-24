import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";

export async function labelInsights(
  s: SessionContext,
  admin: boolean,
  sales: boolean,
) {
  const pg = getSql(),
    org = s.organizationId,
    a = s.access;
  const [summary] =
    await pg`select count(*)::int total,count(*) filter(where exists(select 1 from crm_contact_label x join crm_label l on l.organization_id=x.organization_id and l.id=x.label_id where not l.archived and x.organization_id=c.organization_id and x.contact_id=c.id))::int tagged
 from contact c where c.organization_id=${org} and c.archived_at is null and coalesce(c.wa_identity,'') not like '%@g.us'
 ${a && needsConversationFilter(s) ? pg`and crm_can_read_contact(c.organization_id,c.id,${a.memberId},${a.policy?.scope ?? "all"},${a.policy?.triage ?? true})` : pg``}`;
  const revenue = sales
    ? await pg`with sales as (select d.id,d.amount_cents,x.label_id from lead d join pipeline_stage t on t.organization_id=d.organization_id and d.stage_id=t.id
 join crm_contact_label x on x.organization_id=d.organization_id and x.contact_id=d.contact_id join crm_label l on l.organization_id=x.organization_id and l.id=x.label_id and not l.archived
 where d.organization_id=${org} and d.removed_from_funnel_at is null and t.kind='won' and d.currency='BRL')
 select label_id,sum(amount_cents)::float8 cents,count(*)::int deals from sales group by label_id union all select null,sum(amount_cents)::float8,count(*)::int from (select distinct id,amount_cents from sales) u`
    : [];
  const overall = revenue.find((r) => !r.label_id);
  const trend = admin
    ? await pg`with series as (select (now() at time zone 'America/Sao_Paulo')::date-i as day from generate_series(0,29) i)
 select to_char(day,'DD/MM') day_label,count(*) filter(where h.added)::int adds,count(*) filter(where not h.added)::int drops,count(*) filter(where h.added and h.actor like 'ai:%')::int ai from series left join crm_label_history h on h.organization_id=${org} and h.created_at>=now()-interval '31 days' and (h.created_at at time zone 'America/Sao_Paulo')::date=day group by day order by day`
    : [];
  const history = admin
    ? await pg`select h.created_at,h.added,h.actor,l.name,c.name person from crm_label_history h join contact c on c.organization_id=h.organization_id and c.id=h.contact_id join crm_label l on l.organization_id=h.organization_id and l.id=h.label_id where h.organization_id=${org} order by h.created_at desc limit 30`
    : [];
  const reviews =
    admin && canUseModule(s, "agent", true) && canUseModule(s, "inbox")
      ? await pg`select r.contact_id,r.label_id,r.message_id,c.name person,l.name from crm_label_review r join crm_label l on l.organization_id=r.organization_id and l.id=r.label_id and not l.archived join contact c on c.organization_id=r.organization_id and c.id=r.contact_id where r.organization_id=${org} and r.state='pending' and c.archived_at is null order by r.created_at limit 20`
      : [];
  const teams = admin
    ? await pg`select id,name from crm_team_group where organization_id=${org} order by name`
    : [];
  const workflows = admin
    ? (
        await pg`select count(*)::int n from crm_label_workflow where organization_id=${org} and active`
      )[0]?.n
    : 0;
  return {
    revenue,
    insights: {
      ...summary,
      teams,
      reviews,
      history,
      workflows,
      trend: trend.map((t) => ({ ...t, day: t.day_label })),
      ai: trend.reduce((n, r) => n + r.ai, 0),
      deals: overall?.deals ?? 0,
      cents: overall?.cents ?? 0,
    },
  };
}
