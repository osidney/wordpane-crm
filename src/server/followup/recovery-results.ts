import { getSql } from "@/lib/db";
import type { SessionContext } from "@/lib/auth/session";
import { nativeVisibility } from "@/server/access/scope";

export type RecoveryResult = {
  stage: string;
  started: number;
  open: number;
  attention: number;
  stopped: number;
  sent: number;
  replied: number;
  won: number;
};

// Only the last recovery to send before a response or win gets credit.
export async function recoveryResults(s: SessionContext) {
  const sql = getSql();
  return sql<RecoveryResult[]>`
 with runs as (
  select f.id,f.organization_id,f.conversation_id,f.lead_id,f.lead_stage_id stage,f.state,
    (select min(e.created_at) from followup_event e where e.organization_id=f.organization_id and e.run_id=f.id and e.kind='sent') sent
  from followup_run f
  join conversation c on c.organization_id=f.organization_id and c.id=f.conversation_id
  join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
  where f.organization_id=${s.organizationId} and f.started_at >= now()-interval '30 days'
    and f.lead_stage_id is not null and not c.is_test and p.archived_at is null
    ${nativeVisibility(sql, s, "c")}
 ), attributed as (
  select r.*,
    lead(sent) over (partition by conversation_id order by sent nulls last,id) next_conversation,
    lead(sent) over (partition by lead_id order by sent nulls last,id) next_lead
  from runs r
 )
 select stage, count(*)::int started,
  count(*) filter(where state in ('pending','processing','sending'))::int open,
  count(*) filter(where state in ('action','paused','review','uncertain'))::int attention,
  count(*) filter(where state='stopped')::int stopped,
  count(sent)::int sent,
  count(*) filter(where sent is not null and exists (
    select 1 from message m where m.organization_id=a.organization_id and m.conversation_id=a.conversation_id
      and m.direction='in' and m.type not in ('system','revoked')
      and m.created_at > (a.sent at time zone 'UTC') and m.created_at < (coalesce(a.next_conversation,now()) at time zone 'UTC')
  ))::int replied,
  count(*) filter(where sent is not null and exists (
    select 1 from lead_stage_event e where e.organization_id=a.organization_id and e.lead_id=a.lead_id
      and e.to_stage_kind='won' and not e.approximate
      and e.occurred_at > (a.sent at time zone 'UTC') and e.occurred_at < (coalesce(a.next_lead,now()) at time zone 'UTC')
  ))::int won
 from attributed a group by stage`;
}
