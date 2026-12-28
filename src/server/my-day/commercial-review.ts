import { dealName } from "@/server/tasks/task-deals";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { nativeLinkFilter, nativeVisibility } from "@/server/access/scope";
import { proposalsEnabled } from "@/server/proposals/access";
import { tasksEnabled } from "@/server/tasks/access";

export async function commercialReview(viewer: SessionContext, memberId: string, team: boolean) {
  if (!canUseModule(viewer, "pipeline")) return [];
  const org = viewer.organizationId;
  const sql = getSql();
  const [tracksTasks, tracksProposals] = await Promise.all([
    tasksEnabled(org),
    canUseModule(viewer, "proposals") && proposalsEnabled(org),
  ]);
  const showsQuotes = canUseModule(viewer, "inbox");
  const rows = await sql<{ id: string; title: string; quote: boolean; draft: string | null }[]>`
    with scoped_leads as (
      select l.id, l.next_action, l.next_due, l.stage_id, s.funnel_id, s.position,
        concat_ws(' · ',ct.name,${dealName(sql)}) as title, coalesce(l.last_activity_at, l.created_at) as touched
      from lead l
      join pipeline_stage s on s.id=l.stage_id and s.organization_id=l.organization_id and s.kind='open'
      join contact ct on ct.id=l.contact_id and ct.organization_id=l.organization_id and ct.archived_at is null
      where l.organization_id=${org} and l.removed_from_funnel_at is null
        ${nativeLinkFilter(sql, viewer, "lead", "l")}
        and (
          exists (
            select 1 from conversation c where c.organization_id=l.organization_id and c.contact_id=l.contact_id
              and not c.is_test and not c.archived
              ${team ? sql`` : sql`and coalesce(l.next_owner,l.deal_owner_id,c.assignee_id)=${memberId}`}
              ${nativeVisibility(sql, viewer, "c")}
          ) or (
            not exists (
              select 1 from conversation c where c.organization_id=l.organization_id and c.contact_id=l.contact_id
            )
            ${team ? sql`` : sql`and coalesce(l.next_owner,l.deal_owner_id)=${memberId}`}
          )
        )
    ), candidates as (
      select l.*, ${showsQuotes ? sql`exists (
        select 1 from funnel_ai_suggestion a
        join sales_funnel f on f.id=l.funnel_id and f.organization_id=a.organization_id and f.ai_mode='suggest'
        join pipeline_stage dest on dest.id=a.to_stage and dest.organization_id=a.organization_id
          and dest.funnel_id=f.id and dest.kind='open' and dest.position>l.position
        join conversation c on c.id=a.conversation_id and c.organization_id=a.organization_id
          and not c.is_test and not c.archived
        where a.organization_id=${org} and a.lead_id=l.id and a.state='pending'
          and a.quote is not null and a.from_stage=l.stage_id
          and exists (
            select 1 from jsonb_array_elements(f.ai_rules) rule
            where rule->>'stageId'=dest.id and jsonb_typeof(rule->'quote')='object'
          )
          ${nativeVisibility(sql, viewer, "c")}
      )` : sql`false`} as quote,
      ${tracksProposals ? sql`(
        select p.id from funnel_quote_execution e
        join crm_proposal p on p.organization_id=e.organization_id and p.id=e.proposal_id
          and p.status='draft' and (p.lead_id is null or p.lead_id=e.lead_id)
        join conversation c on c.organization_id=e.organization_id and c.id=e.conversation_id
          and not c.is_test and not c.archived
        where e.organization_id=${org} and e.lead_id=l.id
          ${nativeVisibility(sql, viewer, "c")}
        order by e.created_at desc, e.id limit 1
      )` : sql`null::uuid`} as draft
      from scoped_leads l
    )
    select l.id, l.title, l.quote, l.draft from candidates l
    where l.quote or l.draft is not null or (
      (l.next_due is null or nullif(btrim(l.next_action),'') is null)
      ${tracksTasks ? sql`and not exists (
        select 1 from crm_task t where t.organization_id=${org} and t.status='open' and t.due_at is not null
          and t.links @> jsonb_build_array(jsonb_build_object('kind','lead','id',l.id))
      )` : sql``}
    )
    order by l.quote desc, (l.draft is not null) desc, l.touched desc, l.id limit 12`;
  return rows.map(row => ({
    id: row.id,
    title: row.title,
    detail: row.quote ? "Cotação aguardando revisão"
      : row.draft ? "Proposta em rascunho para revisar"
        : "Negociação sem próximo passo com prazo",
    href: !row.quote && row.draft
      ? "/propostas?" + new URLSearchParams({ id: row.draft, editar: "1" })
      : "/pipeline?" + new URLSearchParams({ oferta: row.id }),
  }));
}
