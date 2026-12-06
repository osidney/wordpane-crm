import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getSql } from "@/lib/db";
import { canReadConversation } from "@/server/access/scope";
import { readableLead } from "@/server/access/authorize";
import { publish } from "@/server/events/bus";
import { moveLeadToStage } from "@/server/leads/stage-history";
import { mismoOrigen } from "@/server/oauth/puerta";

type Params = {params: Promise<{id:string}>};
type Suggestion = {id:string;fromStage:string;toStage:string;stageName:string;conversation:string;reason:string;nextAction:string|null;evidence:string|null;evidenceId:string|null};
const input = z.object({suggestionId:z.uuid(),action:z.enum(["apply","dismiss"])});
const notFound = () => apiError(404,"not_found","Negociação não encontrada.");

async function suggestions(org:string,id:string,suggestionId:string|null) {
  const pg = getSql();
  return pg<Suggestion[]>`
    select a.id,a.from_stage as "fromStage",a.to_stage as "toStage",t.name as "stageName",a.conversation_id as conversation,
      a.reason,a.next_action as "nextAction",left(m.text,300) as evidence,m.id as "evidenceId"
    from funnel_ai_suggestion a join lead l on l.id=a.lead_id and l.organization_id=a.organization_id and l.stage_id=a.from_stage
    join pipeline_stage s on s.id=a.from_stage and s.organization_id=a.organization_id
    join pipeline_stage t on t.id=a.to_stage and t.organization_id=s.organization_id and t.funnel_id=s.funnel_id
    join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id and f.ai_mode='suggest'
    left join message m on m.id=a.evidence_id and m.organization_id=a.organization_id and m.conversation_id=a.conversation_id
    where a.organization_id=${org} and a.lead_id=${id} and a.state='pending'
      and l.removed_from_funnel_at is null and s.kind='open' and t.kind='open' and t.position>s.position
      and f.ai_rules @> jsonb_build_array(jsonb_build_object('stageId',t.id))
      ${suggestionId ? pg`and a.id=${suggestionId}` : pg``}
    order by a.created_at desc,a.id desc limit 10`;
}

export const GET = withAuth(async(session,_request:Request,ctx:Params)=>{
  const {id} = await ctx.params;
  if (!await readableLead(session,id)) return notFound();
  const records = await suggestions(session.organizationId,id,null);
  for (const suggestion of records) {
    if (await canReadConversation(session,suggestion.conversation)) {
      return Response.json({suggestion},{headers:{"Cache-Control":"private, no-store"}});
    }
  }
  return Response.json({suggestion:null},{headers:{"Cache-Control":"private, no-store"}});
});

export const PATCH = withAuth(async(session,request:Request,ctx:Params)=>{
  if (!mismoOrigen(request)) return apiError(403,"origin","Origem não autorizada.");
  const {id} = await ctx.params;
  if (!await readableLead(session,id)) return notFound();
  const form = await parseBody(request,input);
  if (!form.ok) return form.response;
  const org = session.organizationId;
  const [item] = await suggestions(org,id,form.data.suggestionId);
  if (!item || !await canReadConversation(session,item.conversation)) return apiError(404,"suggestion","Sugestão indisponível.");
  if (form.data.action === "dismiss") {
    const [updated] = await getSql()`update funnel_ai_suggestion set state='dismissed',reviewed_at=now(),reviewed_by=${session.userId}
      where organization_id=${org} and id=${item.id} and state='pending' returning id`;
    if (updated) publish(org,{type:"pipeline.updated",data:{}});
    return updated ? new Response(null,{status:204}) : apiError(409,"changed","A sugestão já foi analisada.");
  }
  const moved = await moveLeadToStage({
    organizationId:org,leadId:id,toStageId:item.toStage,expectedStageId:item.fromStage,source:"dueno",actorUserId:session.userId,
    guard: async tx=>{
      const [row] = await tx.execute(sql`
        select a.id from funnel_ai_suggestion a
        join pipeline_stage s on s.id=a.from_stage and s.organization_id=a.organization_id
        join pipeline_stage t on t.id=a.to_stage and t.organization_id=s.organization_id and t.funnel_id=s.funnel_id
        join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id and f.ai_mode='suggest'
        where a.organization_id=${org} and a.lead_id=${id} and a.id=${item.id} and a.state='pending'
          and s.kind='open' and t.kind='open' and t.position>s.position and f.ai_rules @> jsonb_build_array(jsonb_build_object('stageId',t.id))
        for update of a for share of f,s,t`);
      return !!row;
    },
    afterMove:async tx=>{
      await tx.execute(sql`update funnel_ai_suggestion set state='applied',reviewed_at=now(),reviewed_by=${session.userId}
        where id=${item.id} and organization_id=${org}`);
      const detail = item.nextAction ? "\nPróxima ação sugerida: "+item.nextAction : "";
      await tx.execute(sql`insert into lead_activity(id,lead_id,actor_id,kind,body)
        values(${randomUUID()},${id},${session.userId},'note',${"Sugestão da IA aplicada pela equipe. " + item.reason + detail})`);
    },
  });
  if (!moved.ok) return apiError(409,"changed","A negociação ou as regras mudaram. Atualize e revise a sugestão.");
  publish(org,{type:"pipeline.updated",data:{}});
  publish(org,{type:"conversation.updated",data:{conversation:{id:item.conversation}}});
  return new Response(null,{status:204});
});
