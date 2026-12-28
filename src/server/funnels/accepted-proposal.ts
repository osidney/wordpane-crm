import { sql } from "drizzle-orm";
import { getSql } from "@/lib/db";
import { randomUUID } from "node:crypto";
import { publish } from "@/server/events/bus";
import { moveLeadToStage } from "@/server/leads/stage-history";

export async function advanceAcceptedProposal(org: string,proposal: string) {
  const pg = getSql();
  const [entry] = await pg<{leadId:string;from:string;to:string}[]>`
    select l.id as "leadId",s.id as "from",t.id as "to" from crm_proposal p
    join lead l on l.id=p.lead_id and l.contact_id=p.contact_id and l.organization_id=p.organization_id and l.removed_from_funnel_at is null
    join pipeline_stage s on s.id=l.stage_id and s.organization_id=l.organization_id
    join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id and f.ai_mode='automatic'
    join pipeline_stage t on t.id=f.ai_accepted_stage and t.organization_id=f.organization_id and t.funnel_id=f.id
    where p.organization_id=${org} and p.id=${proposal} and p.status='accepted'
      and s.kind='open' and t.kind='open' and t.position>s.position
      and not exists(select 1 from funnel_proposal_stage_receipt r where r.organization_id=p.organization_id and r.proposal_id=p.id)
    limit 1`;
  if (!entry) return;
  const result = await moveLeadToStage({
    organizationId:org,leadId:entry.leadId,expectedStageId:entry.from,toStageId:entry.to,source:"sistema",
    guard:async tx=>{
      const [rule] = await tx.execute(sql`
        select f.id from pipeline_stage s join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id
        join pipeline_stage t on t.id=f.ai_accepted_stage and t.organization_id=f.organization_id and t.funnel_id=f.id
        where s.id=${entry.from} and t.id=${entry.to} and s.organization_id=${org} and f.ai_mode='automatic'
          and exists(select 1 from crm_proposal p where p.organization_id=${org}
            and p.id=${proposal} and p.lead_id=${entry.leadId} and p.status='accepted')
          and s.kind='open' and t.kind='open' and t.position>s.position for share of f,s,t`);
      if (!rule) return false;
      const [receipt]=await tx.execute(sql`insert into funnel_proposal_stage_receipt(organization_id,proposal_id)
        values(${org},${proposal}) on conflict do nothing returning proposal_id`);
      return !!receipt;
    },
    afterMove:async tx=>{
      await tx.execute(sql`insert into lead_activity(id,lead_id,kind,body)
        values(${randomUUID()},${entry.leadId},'note','Etapa atualizada após aceite da proposta pelo cliente.')`);
    },
  });
  if (result.ok && result.changed) publish(org,{type:"pipeline.updated",data:{}});
}
