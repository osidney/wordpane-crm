import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { proposalsEnabled } from "./access";
import { ProposalError } from "./service";

export async function proposalActivity(org: string, id: string) {
  const pg = getSql();
  const [current] = await pg`select p.opened_at as "openedAt", p.followup_days as days,
    p.followup_done_at as done, p.status, case when p.valid_until>=(now() at time zone 'America/Sao_Paulo')::date then r.return_on::text end as "returnOn" , f.proposal_sent_at as sent
    from crm_proposal p left join crm_proposal_return r on r.id=p.id and r.organization_id=p.organization_id
    left join crm_proposal_fulfillment f on f.proposal_id=p.id and f.organization_id=p.organization_id
    where p.organization_id=${org} and p.id=${id}`;
  if (!current) throw new ProposalError("Proposta não encontrada.",404);
  const revisions = await pg`select saved_at as at, document, row_number() over (order by id)::int as number
    from crm_proposal_revision where organization_id=${org} and proposal_id=${id} order by id desc limit 20`;
  return {...current, revisions};
}

// One alert per document. Acceptance supersedes open and follow-up alerts.
export async function proposalNotices(session: SessionContext) {
  const org = session.organizationId;
  if(!canUseModule(session,"proposals") || !await proposalsEnabled(org)) return [];
  return getSql()`select p.id, 'proposal' kind, p.title contact, '/propostas?id='||p.id href,
    x.flag as version, case x.flag when 4 then 'Proposta aceita' when 2 then 'Fazer retorno da proposta'
      else 'Link da proposta aberto' end as action,
    case x.flag when 4 then p.accepted_at when 2 then r.return_on::timestamp at time zone 'America/Sao_Paulo'
      else p.opened_at end due
    from crm_proposal p left join crm_proposal_return r on r.organization_id=p.organization_id and r.id=p.id
    cross join lateral (select case
      when p.status='accepted' and (p.notice_seen & 4)=0 then 4
      when p.status='published' and r.return_on<=(now() at time zone 'America/Sao_Paulo')::date
        and (p.notice_seen & 2)=0 then 2
      when p.status='published' and p.opened_at is not null and (p.notice_seen & 1)=0 then 1
    end as flag) x
    where p.organization_id=${org} and p.created_by=${session.userId}
    and (p.status='accepted' or p.valid_until>=(now() at time zone 'America/Sao_Paulo')::date)
    and x.flag is not null order by due desc limit 20`;
}
