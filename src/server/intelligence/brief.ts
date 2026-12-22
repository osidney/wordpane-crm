import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { businessTimezone, resolvePeriod } from "@/server/analytics/period";
import { dayIsoInTz, addDaysISO } from "@/lib/time/slots";
import { getBranding } from "@/server/branding";
import { salesBlock } from "@/server/analytics/sales";
import { asaasEnabled } from "@/server/asaas/access";
import { agendaEnabled } from "@/server/agenda/flag";
import { diagnose } from "@/server/management/diagnose";
import { recoveryCandidates } from "@/server/my-day/recovery";
import { startDate, type Range } from "@/lib/intelligence/brief";

export async function executive(s: SessionContext, range: Range) {
  if (s.role !== "owner" || !canUseModule(s, "agent"))
    throw Error("Acesso restrito");
  const org = s.organizationId,
    sql = getSql();
  const [[owner], timezone, { currency }, modules, [connected]] =
    await Promise.all([
      sql`select id from member where organization_id=${org} and user_id=${s.userId} and role='owner' and not team_invitation_pending`,
      businessTimezone(org),
      getBranding(org),
      sql`select module from settings_module where organization_id=${org}`,
      sql`select 1 from asaas_connection where organization_id=${org} and active and environment='production' limit 1`,
    ]);
  if (!owner) throw Error("Membro indisponível");
  const active = new Set(modules.map((row) => row.module));
  const today = dayIsoInTz(new Date(), timezone),
    from = startDate(today, range);
  const period = resolvePeriod({ from, to: today, timezone }),
    start = period.start.toISOString(),
    end = period.end.toISOString();
  const tomorrow = resolvePeriod({
    timezone,
    from: addDaysISO(today, 1),
    to: addDaysISO(today, 1),
  }).end.toISOString();
  const visible = sql`p.organization_id=${org} and p.archived_at is null and not exists(select from conversation c where c.organization_id=p.organization_id and c.contact_id=p.id and (c.is_test or c.crm_confidential))`;
  const [
    sales,
    leads,
    proposals,
    payments,
    bookings,
    findings,
    recovery,
    [state],
    team,
  ] = await Promise.all([
    salesBlock(org, period, currency),
    sql<
      {
        id: string;
        name: string;
        stage: string;
        late: boolean;
        amount: number | null;
        total: number;
        count: number;
        priced: number;
        currency: string;
      }[]
    >`
 select l.id,p.name,st.name stage,l.next_due is not null as late,l.amount_cents amount,l.currency,
 coalesce(sum(l.amount_cents) filter(where l.currency=${currency}) over(),0)::float8 as total,
 count(*) over()::int as count,count(l.amount_cents) filter(where l.currency=${currency}) over()::int priced
 from lead l join contact p on p.organization_id=l.organization_id and p.id=l.contact_id
 join pipeline_stage st on st.organization_id=l.organization_id and st.id=l.stage_id
 where ${visible} and st.kind='open' and l.removed_from_funnel_at is null and
 (l.next_due<now() or (l.next_due is null and coalesce(l.last_activity_at,l.created_at)<now()-interval '7 days'))
 order by l.next_due nulls last,l.amount_cents desc nulls last,l.id limit 50`,
    active.has("proposals")
      ? sql<
          {
            id: string;
            title: string;
            name: string;
            amount: number;
            count: number;
          }[]
        >`
 select a.id,a.title,p.name,a.total_cents amount,count(*) over()::int as count
 from crm_proposal a join contact p on p.id=a.contact_id and p.organization_id=a.organization_id where ${visible} and a.status='published' and a.valid_until>=${today}::date order by a.valid_until,a.id limit 20`
      : [],
    asaasEnabled() && connected
      ? sql<
          { received: number; tracked: number; late: number; count: number }[]
        >`
 with charges as (
 select a.id,a.amount_cents,a.payment_status,a.due_date,a.payment_confirmed_at,a.lead_id,
 a.payment_status in ('RECEIVED','RECEIVED_IN_CASH','DUNNING_RECEIVED') and a.payment_confirmed_at>=${start}::timestamptz and a.payment_confirmed_at<${end}::timestamptz as paid,
 (a.payment_status in ('OVERDUE','DUNNING_REQUESTED') or (a.payment_status='PENDING' and a.due_date<${today})) and a.payment_confirmed_at is null as overdue
 from asaas_charge a join conversation c on c.organization_id=a.organization_id and c.id=a.conversation_id
 where a.organization_id=${org} and a.environment='production' and a.create_state='ready' and not c.is_test and not c.crm_confidential)
 select coalesce(sum(amount_cents) filter(where paid),0)::float8 as received,
 coalesce(sum(amount_cents) filter(where paid and exists(select from commercial_recovery r
 where r.organization_id=${org} and r.lead_id=charges.lead_id and r.sent_at<=charges.payment_confirmed_at and
 (r.proposal_id::text=charges.id or (r.kind='quote' and exists(select from funnel_quote_execution q where q.organization_id=r.organization_id and q.lead_id=r.lead_id and q.conversation_id=r.conversation_id and q.evidence_id=r.source_id and q.proposal_id::text=charges.id))))),0)::float8 as tracked,
 coalesce(sum(amount_cents) filter(where overdue),0)::float8 as late,count(*) filter(where overdue)::int as count from charges`
      : [],
    agendaEnabled()
      ? sql<
          { id: string; title: string; day: string; time: string }[]
        >`select b.id,b.title,to_char(b.scheduled_at at time zone ${timezone},'YYYY-MM-DD') as day,to_char(b.scheduled_at at time zone ${timezone},'HH24:MI') as time
 from booking b where b.organization_id=${org} and not b.is_test and b.status='agendada' and b.scheduled_at>=now() and b.scheduled_at<${tomorrow}::timestamptz and not exists(select from conversation c where c.organization_id=b.organization_id and (c.id=b.conversation_id or c.contact_id=b.contact_id) and (c.crm_confidential or c.is_test)) order by b.scheduled_at limit 60`
      : [],
    diagnose(org, String(owner.id)),
    recoveryCandidates(s, today, String(owner.id), true),
    sql`select coalesce((select paused from management_space where organization_id=${org}),true) paused,
 (select count(*)::int from management_log where organization_id=${org} and executed and created_at>=${start}::timestamptz and created_at<${end}::timestamptz) executed`,
    sql<{ name: string; waiting: number; due: number }[]>`
 select coalesce(u.name,'Sem responsável') as name,count(*)::int waiting,count(*) filter(where c.last_inbound_at < now()-interval '1 day')::int due
 from conversation c left join member m on m.organization_id=c.organization_id and m.id=c.assignee_id left join "user" u on u.id=m.user_id
 where c.organization_id=${org} and not c.archived and not c.is_test and not c.crm_confidential and c.last_inbound_at is not null and (c.last_team_out_at is null or c.last_inbound_at>c.last_team_out_at)
 group by m.id,u.name order by due desc,waiting desc limit 20`,
  ]);
  return {
    range,
    timezone,
    today,
    from,
    currency,
    kpis: sales.kpis,
    leads,
    proposals,
    payments: payments[0] ?? null,
    bookings,
    findings,
    recovery,
    paused: Boolean(state?.paused),
    executed: Number(state?.executed ?? 0),
    team,
    modules: [...active] as string[],
  };
}
export type Brief = Awaited<ReturnType<typeof executive>>;
