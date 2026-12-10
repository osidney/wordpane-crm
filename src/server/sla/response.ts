import { sql } from "drizzle-orm";

// Operadores identificados são atribuídos individualmente. Respostas enviadas
// pelo celular permanecem no total da equipe sem atribuição individual.
function reply(alias: string, humanOnly = false) {
  const m = sql.identifier(alias);
  return sql`${m}.direction='out' and ${m}.status in ('sent','delivered','read')
    and ${m}.type not in ('revoked','feedback_invite')
    and (${m}.feedback_operator_id is not null or ${m}.origin='manual'
      ${humanOnly ? sql`` : sql`or ${m}.ai_generated or ${m}.origin='ai'`})`;
}

export function slaCycleStart(conversation: string, before?: string) {
  const c = sql.identifier(conversation);
  const r = before && sql.identifier(before);
  const cutoff = r ? sql`and (m.created_at,m.id)<(${r}.created_at,${r}.id)` : sql``;
  const until = r ? sql`and b.occurred_at<=${r}.created_at` : sql``;
  const handoffCutoff = r ? sql`and ${c}.handoff_at<=${r}.created_at` : sql``;
  const beforeInbound = r ? sql`and (i.created_at,i.id)<(${r}.created_at,${r}.id)` : sql``;
  return sql<string | null>`(
    with boundaries as (
      select max(b.occurred_at) filter (where b.kind='closed') as closed,
        max(b.occurred_at) filter (where b.kind='handoff') as handoff
      from crm_sla_boundary b where b.organization_id=${c}.organization_id and b.conversation_id=${c}.id ${until}
    ), state as (
      select greatest(boundaries.closed,
        case when ${c}.feedback_closed_at is not null
          ${r ? sql`and ${c}.feedback_closed_at at time zone 'UTC' <= ${r}.created_at` : sql``}
          then ${c}.feedback_closed_at at time zone 'UTC' end) as closed,
        greatest(boundaries.handoff, case when ${c}.handoff_reason is distinct from 'manual_reply'
          ${handoffCutoff} then ${c}.handoff_at end) as handoff
      from boundaries
    ), previous as (
      select greatest(state.closed, (select m.created_at from message m where
        m.organization_id=${c}.organization_id and m.conversation_id=${c}.id and ${reply("m", true)}
        ${cutoff} order by m.created_at desc,m.id desc limit 1)) as human,
        state.closed,state.handoff
      from state
    )
    select to_char(case when previous.handoff is not null
          and previous.handoff > coalesce(previous.human, '-infinity'::timestamp)
          and exists (select 1 from message i where i.organization_id=${c}.organization_id and i.conversation_id=${c}.id
            and i.direction='in' and i.type<>'revoked' and i.created_at<=previous.handoff
            and i.created_at>=coalesce(previous.closed,'-infinity'::timestamp))
        then ${r ? sql`case when ${reply(before!, true)} then previous.handoff end` : sql`previous.handoff`}
        else (
          select min(i.created_at)
          from (select m.created_at,m.id from message m where m.organization_id=${c}.organization_id
            and m.conversation_id=${c}.id and ${reply("m")} ${cutoff}
            order by m.created_at desc,m.id desc limit 1) last_reply
          right join message i on true where i.organization_id=${c}.organization_id
            and i.conversation_id=${c}.id and i.direction='in' and i.type<>'revoked'
            and i.created_at >= coalesce(previous.closed,'-infinity'::timestamp)
            and (last_reply.id is null or (i.created_at,i.id)>(last_reply.created_at,last_reply.id)) ${beforeInbound}
        ) end, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
    from previous
  )`;
}

export const slaReply = reply;
