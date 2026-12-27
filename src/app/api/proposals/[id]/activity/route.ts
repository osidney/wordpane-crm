import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { agendaEnabled } from "@/server/agenda/flag";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { proposalActivity } from "@/server/proposals/activity";
import { documentRoute, requireId, type ProposalParams } from "@/server/proposals/http";

export const GET = documentRoute(async (s, _req, {params}: ProposalParams) =>
  Response.json({...await proposalActivity(s.organizationId,requireId((await params).id)),calendar:agendaEnabled() && canUseModule(s,"calendar")}));

export const PATCH = documentRoute(async (s, req, {params}: ProposalParams) => {
  if(!canUseModule(s,"proposals",true)) return apiError(403,"forbidden","Sem permissão para editar propostas.");
  const id=requireId((await params).id);
  const input=await parseBody(req,z.union([z.object({days:z.number().int().min(1).max(30).nullable()}),z.object({done:z.boolean()})]));
  if(!input.ok) return input.response;
  const pg=getSql();
  const patch="days" in input.data ? pg`followup_days=${input.data.days},followup_done_at=null,notice_seen=notice_seen & ~2` :
    pg`followup_done_at=case when ${input.data.done} then now() else null end, notice_seen=notice_seen & ~2`;
  const changed=await pg`update crm_proposal set ${patch}
    where organization_id=${s.organizationId} and id=${id} and status in ('draft','published')
    and (status='draft' or valid_until>=(now() at time zone 'America/Sao_Paulo')::date)
    ${"done" in input.data ? pg`and status='published' and followup_days is not null` : pg``}
    ${"done" in input.data && input.data.done ? pg`and exists(select from crm_proposal_return r where r.id=crm_proposal.id and r.organization_id=crm_proposal.organization_id)` : pg``} returning id`;
  if(!changed.length) return apiError(409,"closed","Esta proposta não permite mais alterações.");
  return Response.json({...await proposalActivity(s.organizationId,id),calendar:agendaEnabled() && canUseModule(s,"calendar")});
});
