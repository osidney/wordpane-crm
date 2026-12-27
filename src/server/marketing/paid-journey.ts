"use server";
import { z } from "zod";
import { getSql } from "@/lib/db";
import { marketingOwner, filters } from "./access";
import { getMarketingReport } from "./analytics/queries";
import { acquisitions } from "./analytics/acquisition";
import { atribucionEnabled } from "@/server/attribution/flag";
import { businessTimezone } from "@/server/analytics/period";

export async function journeyPage(
  scope: unknown,
  search: string,
  page: number,
) {
  const s = await marketingOwner(),
    q = filters.safeParse(scope);
  if (
    !s ||
    !q.success ||
    typeof search !== "string" ||
    search.length > 120 ||
    !Number.isSafeInteger(page) ||
    page < 0
  )
    throw Error("Consulta inválida");
  const { currency, days, provider, account } = q.data;
  const report = await getMarketingReport(
    s.organizationId,
    days,
    currency,
    false,
    undefined,
    provider,
    account,
    true,
    true,
  );
  const clean = (str: string) =>
    str
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase();
  const term = clean(search.trim());
  const rows = report.leads.filter((l) =>
    clean([l.name, l.campaign, l.ad].join(" ")).includes(term),
  );
  return { total: rows.length, items: rows.slice(10 * page, 10 * page + 10) };
}

type Step = {
  moment: string;
  title: string;
  detail: string | null;
  conversation: string | null;
};
export async function paidJourney(contact: string) {
  const s = await marketingOwner();
  if (!s || !z.string().min(1).max(160).safeParse(contact).success) return null;
  const db = getSql(),
    org = s.organizationId;
  const [lead] = await db<
    {
      id: string;
      name: string;
      stage: string;
      funnel: string;
      currency: string;
      cents: number | null;
    }[]
  >`select l.id,c.name,p.name stage,f.name funnel,l.currency,l.amount_cents cents
 from lead l join contact c on c.organization_id=l.organization_id and c.id=l.contact_id
 join pipeline_stage p on p.organization_id=l.organization_id and p.id=l.stage_id
 join sales_funnel f on f.organization_id=l.organization_id and f.id=p.funnel_id
 where l.organization_id=${org} and c.id=${contact} and l.removed_from_funnel_at is null and c.archived_at is null and c.wa_identity !~ '@g[.]us$'
 and not exists(select from conversation v where v.organization_id=l.organization_id and v.contact_id=l.contact_id and (v.is_test or v.crm_confidential))`;
  if (!lead) return null;
  const [tz, origins, events] = await Promise.all([
    businessTimezone(org),
    acquisitions(s, [contact]),
    db<Step[]>`
 with l as (select * from lead where organization_id=${org} and id=${lead.id} and contact_id=${contact}),
 v as (select c.* from conversation c join l using(organization_id,contact_id) where not c.is_test and not c.crm_confidential),
 msg as (select m.* from message m join v on v.id=m.conversation_id and v.organization_id=m.organization_id),
 proposals as (select p.* from crm_proposal p join l using(organization_id,contact_id) where p.status in ('published','accepted') and p.created_at>=l.created_at at time zone 'UTC'
 and not exists(select from lead o where o.organization_id=l.organization_id and o.contact_id=l.contact_id and o.id<>l.id and o.created_at<=p.created_at at time zone 'UTC')),
 timeline as (
 select created_at t,'Negociação criada' title,null::text detail,null::text conversation from l
 union all select a.created_at,case lower(a.source_type) when 'ad' then 'Referência de anúncio' when 'post' then 'Publicação' else 'Referência recebida' end,left(a.headline,120),v.id from ad_attribution a join v on v.id=a.conversation_id and v.organization_id=a.organization_id and v.contact_id=a.contact_id
 union all select a.created_at,'Formulário recebido',null,null from form_answer a join l on l.id=a.lead_id and l.organization_id=a.organization_id
 union all select min(m.created_at),'Primeira mensagem recebida',v.channel::text,v.id from msg m join v on v.id=m.conversation_id where m.direction='in' group by v.channel,v.id
 union all select min(m.created_at),case when m.ai_generated then 'Primeira resposta da IA' else 'Primeira resposta da equipe' end,null,m.conversation_id from msg m where m.direction='out' and m.status<>'failed' group by m.ai_generated,m.conversation_id
 union all select e.occurred_at,case when e.to_stage_kind='won' then 'Venda ganha' when e.to_stage_kind='lost' then 'Venda perdida' when e.to_stage_id=f.qualified_stage then 'Lead qualificado' else 'Mudança de etapa' end,concat_ws(' · ',e.to_stage_name,e.loss_reason,case when e.approximate then 'Horário estimado' end),null from lead_stage_event e join l on e.organization_id=l.organization_id and e.lead_id=l.id left join pipeline_stage p on p.id=e.to_stage_id and p.organization_id=l.organization_id left join sales_funnel f on f.id=p.funnel_id and f.organization_id=l.organization_id
 union all select b.created_at,'Agendamento criado',concat_ws(' · ',b.title,b.status),null from booking b join l on b.organization_id=l.organization_id and b.lead_id=l.id where not b.is_test
 union all select b.scheduled_at,'Reunião realizada',b.title,null from booking b join l on b.organization_id=l.organization_id and b.lead_id=l.id where not b.is_test and b.status='realizada'
 union all select p.created_at at time zone 'UTC','Proposta criada',p.title,null from proposals p
 union all select p.accepted_at at time zone 'UTC','Proposta aceita',p.title,null from proposals p where p.accepted_at is not null
 union all select a.payment_confirmed_at at time zone 'UTC','Pagamento confirmado',concat('R$ ',replace((a.amount_cents/100.0)::numeric(18,2)::text,'.',',')),a.conversation_id from asaas_charge a join l on a.organization_id=l.organization_id and a.lead_id=l.id join v on a.conversation_id=v.id and a.organization_id=v.organization_id where a.environment='production' and a.create_state='ready' and a.payment_confirmed_at is not null and a.payment_status in ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH','DUNNING_RECEIVED')
 ) select to_char(t,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') moment,title,detail,conversation from timeline where t is not null order by t,title`,
  ]);
  return { lead, tz, origin: origins.get(contact), events: [...events] };
}

export async function adsDiagnostics() {
  const s = await marketingOwner();
  if (!s) throw Error("Sem acesso");
  const org = s.organizationId,
    db = getSql();
  const [funnels, counts] = await Promise.all([
    db<
      {
        name: string;
        qualified: string | null;
        google: boolean;
        meta: boolean;
      }[]
    >`select f.name,p.name qualified, f.google_enabled google,f.meta_enabled meta from sales_funnel f left join pipeline_stage p on p.organization_id=f.organization_id and p.funnel_id=f.id and p.id=f.qualified_stage where f.organization_id=${org} order by f.name`,
    db<
      {
        recent: number;
        failed: number;
        channels: number;
        refs: number;
        clicks: number;
        direct: number;
        issues: number;
      }[]
    >`select
 (select count(*)::int from marketing_account where organization_id=${org} and enabled and sync_error is null and synced_at>=now()-interval '1 day') recent,
 (select count(*)::int from marketing_account where organization_id=${org} and enabled and (sync_error is not null or synced_at is null or synced_at<now()-interval '1 day')) failed,
 (select count(distinct channel)::int from conversation where organization_id=${org} and not is_test and not crm_confidential and last_inbound_at>now()-interval '30 days') channels,
 (select count(*)::int from ad_attribution a join conversation c on c.organization_id=a.organization_id and c.id=a.conversation_id where a.organization_id=${org} and not c.is_test and not c.crm_confidential and lower(a.source_type)='ad' and a.created_at>=now()-interval '30 days') refs,
 (select count(*)::int from lead where organization_id=${org} and created_at>=now()-interval '30 days' and removed_from_funnel_at is null and ad_origin ?| array['utm_campaign','utm_content','gclid','fbclid','ttclid']) clicks,
 (select count(*)::int from funnel_conversion where organization_id=${org} and state='failed') direct,
 (select count(*)::int from marketing_conversion_receipt where organization_id=${org} and state in ('refused','uncertain')) issues`,
  ]);
  return {
    funnels: [...funnels],
    counts: counts[0]!,
    simulator: process.env.WORDPANE_LOCAL_SIMULATOR === "1",
    ctwa: atribucionEnabled(),
    zernio: process.env.MARKETING_CONVERSION_WRITES === "1",
  };
}
