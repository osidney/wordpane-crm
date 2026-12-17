import { getSql } from "@/lib/db";
import type { Review, ReviewData, AttemptMetric } from "@/lib/attempt-review";
import { CompanyError } from "./company-model";
import { specialistDirectory } from "./specialist";

export async function attemptReview(
  org: string,
  user: string,
  admin: boolean,
  id: string,
  input?: Review,
): Promise<ReviewData> {
  if (input?.finalCents !== undefined && !admin)
    throw new CompanyError(
      403,
      "Somente a administração pode conferir custos.",
    );
  const agents = (await specialistDirectory(org)).agents.map(
    ({ id, name }) => ({ id, name }),
  );
  return getSql().begin(async (tx) => {
    const [row] =
      await tx`select e.*,crm_cadence_delivery(e) delivery from prospect_cadence_execution e
join prospect_company p on p.organization_id=e.organization_id and p.id=e.company_id
join member m on m.organization_id=e.organization_id and m.user_id=${user}
where e.organization_id=${org} and e.id=${id} and (${admin} or (e.actor=m.user_id and m.id=p.cadence_owner)) for update of e`;
    if (!row) throw new CompanyError(404, "Tentativa indisponível.");
    if (row.assisted_by && !agents.some((a) => a.id === row.assisted_by))
      agents.push({ id: row.assisted_by, name: row.assistant_name });
    const current = {
      revision: row.review_revision,
      result: row.review_result,
      objection: row.objection,
      agent: row.assisted_by,
      finalCents: row.final_cents,
      admin,
      agents,
      delivery: row.delivery,
    };
    if (!input) return current;
    if (input.revision !== row.review_revision)
      throw new CompanyError(409, "Resultado alterado. Reabra a revisão.");
    const agent = agents.find((a) => a.id === input.agent);
    if (input.agent && !agent)
      throw new CompanyError(422, "Selecione um especialista disponível.");
    if (
      input.result &&
      !["manual", "sent", "delivered", "read", "replied"].includes(row.delivery)
    )
      throw new CompanyError(
        409,
        "Aguarde a confirmação do canal antes de registrar o atendimento.",
      );
    if (input.result === "unanswered" && row.delivery === "replied")
      throw new CompanyError(409, "O canal já registrou uma resposta.");
    const cost =
      input.finalCents === undefined ? row.final_cents : input.finalCents;
    await tx`update prospect_cadence_execution set review_revision=review_revision+1,review_result=${input.result},objection=${input.objection},
assisted_by=${input.agent},assistant_name=${agent?.name ?? null},reviewed_at=now(),reviewed_by=${user},final_cents=${cost}
where organization_id=${org} and id=${id}`;
    return {
      ...current,
      ...input,
      revision: input.revision + 1,
      finalCents: cost,
    };
  });
}

export async function attemptMetrics(org: string) {
  return getSql()<AttemptMetric[]>`with attempts as materialized (
select e.*,crm_cadence_delivery(e) delivery from prospect_cadence_execution e where e.organization_id=${org}
), contacts as materialized (
select *,coalesce(review_result in ('answered','objection'),false) or delivery='replied' as answered
from attempts
), wins as (
select distinct on (c.linked_lead) c.id from contacts c
join lead_stage_event l on l.organization_id=c.organization_id and l.lead_id=c.linked_lead
and not l.approximate and l.to_stage_kind='won'
and l.occurred_at>=c.created_at and l.occurred_at<c.created_at+interval '30 days'
where c.answered
order by c.linked_lead,l.occurred_at,c.created_at desc,c.id
), refusals as (
select distinct on (p.id,r.channel) c.id from prospect_company p
cross join lateral crm_cadence_refusals(p) r
join contacts c on c.organization_id=p.organization_id and c.company_id=p.id and c.channel=r.channel and c.created_at<=r.refused_at
where p.organization_id=${org} and c.delivery in ('sent','delivered','read','replied','manual')
order by p.id,r.channel,c.created_at desc,c.id
)
select c.channel,coalesce(c.assistant_name,'Sem IA informada') agent,coalesce(u.name,'Ex-integrante') actor,
count(*)::int attempts,count(*) filter(where c.answered)::int answered,
count(c.objection)::int objections,array_remove(array_agg(distinct c.objection),null) categories,
count(w.id)::int sales,count(r.id)::int refusals,
coalesce(sum(c.final_cents),0)::float8 "finalCents",
count(*) filter(where c.final_cents is null)::int pending,
coalesce(sum(c.estimated_cents) filter(where c.final_cents is null),0)::float8 estimated,
count(*) filter(where c.final_cents is null and c.estimated_cents is null)::int unknown
from contacts c left join wins w on w.id=c.id left join refusals r on r.id=c.id
left join member m on m.organization_id=c.organization_id and m.user_id=c.actor
left join "user" u on u.id=m.user_id
group by c.channel,c.assisted_by,c.assistant_name,c.actor,u.name order by attempts desc,actor,agent,c.channel,c.actor,c.assisted_by`;
}
