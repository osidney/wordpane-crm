import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { funnelAiRuleSchema, funnelQuoteSchema, missingFunnelFields, type FunnelAiRule, type FunnelQuote } from "@/lib/funnel-ai";
import { prepareQuote, recordQuoteExecution, usableQuoteEvidence } from "@/server/funnels/quote";
import { tasksEnabled } from "@/server/tasks/access";
import { canReadConversation, contactScope, conversationScope } from "@/server/access/scope";
import { readableLead } from "@/server/access/authorize";
import { publish } from "@/server/events/bus";
import { moveLeadToStage } from "@/server/leads/stage-history";
import { mismoOrigen } from "@/server/oauth/puerta";

type Params = {params: Promise<{id:string}>};
type Suggestion = {id:string;fromStage:string;toStage:string;stageName:string;conversation:string;reason:string;nextAction:string|null;evidence:string|null;evidenceId:string|null;contact:string;quote:FunnelQuote|null};
const input = z.object({suggestionId:z.uuid(),action:z.enum(["apply","dismiss"])});
const notFound = () => apiError(404,"not_found","Negociação não encontrada.");

async function suggestions(org:string,id:string,suggestionId:string|null) {
  const pg = getSql();
  return pg<Suggestion[]>`
    select a.id,a.from_stage as "fromStage",a.to_stage as "toStage",t.name as "stageName",a.conversation_id as conversation,
      a.reason,a.next_action as "nextAction",left(coalesce(nullif(m.text,''),n.transcript),300) as evidence,
      m.id as "evidenceId",l.contact_id as contact,a.quote
    from funnel_ai_suggestion a join lead l on l.id=a.lead_id and l.organization_id=a.organization_id and l.stage_id=a.from_stage
    join conversation source_chat on source_chat.organization_id=a.organization_id
      and source_chat.id=a.conversation_id and source_chat.contact_id=l.contact_id
    join pipeline_stage s on s.id=a.from_stage and s.organization_id=a.organization_id
    join pipeline_stage t on t.id=a.to_stage and t.organization_id=s.organization_id and t.funnel_id=s.funnel_id
    join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id and f.ai_mode='suggest'
    left join message m on m.id=a.evidence_id and m.organization_id=a.organization_id and m.conversation_id=a.conversation_id
    left join audio_note n on n.organization_id=m.organization_id and n.message_id=m.id and n.show_transcript and m.type<>'revoked'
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
    if ((!suggestion.quote || canUseModule(session,"inbox")) && await canReadConversation(session,suggestion.conversation)) {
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
      where organization_id=${org} and lead_id=${id} and id=${item.id} and state='pending' returning id`;
    if (updated) publish(org,{type:"pipeline.updated",data:{}});
    return updated ? new Response(null,{status:204}) : apiError(409,"changed","A sugestão já foi analisada.");
  }
  const payload = item.quote ? funnelQuoteSchema.safeParse(item.quote) : null;
  if (payload && (!payload.success || !item.evidenceId))
    return apiError(409,"changed","A mensagem que originou esta cotação está indisponível.");
  const quote = payload?.success && item.evidenceId ? {...payload.data,evidenceId:item.evidenceId} : null;
  const draft = await prepareQuote(org,item.contact,quote);
  if (quote && (!canUseModule(session,"inbox") ||
      ((await tasksEnabled(org)) && !canUseModule(session,"tasks",true)) ||
      (draft && !canUseModule(session,"proposals",true))))
    return apiError(403,"permission","Você precisa de acesso aos módulos usados para preparar a cotação.");
  let quoteRule: FunnelAiRule | null = null;
  let prepared: Awaited<ReturnType<typeof recordQuoteExecution>>;
  const chatAccess = conversationScope(session,"c");
  const profileAccess = contactScope(session);


  const moved = await moveLeadToStage({
    organizationId:org,leadId:id,toStageId:item.toStage,expectedStageId:item.fromStage,source:"dueno",actorUserId:session.userId,
    guard: async tx=>{
      const [row] = await tx.execute<{rule:unknown;ficha:Record<string,unknown>|null}>(sql`
        select rules.rule,contact.ficha from funnel_ai_suggestion a
        join pipeline_stage s on s.id=a.from_stage and s.organization_id=a.organization_id
        join pipeline_stage t on t.id=a.to_stage and t.organization_id=s.organization_id and t.funnel_id=s.funnel_id
        join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id and f.ai_mode='suggest'
        join conversation c on c.id=a.conversation_id and c.organization_id=a.organization_id and c.contact_id=${item.contact}
        join contact on contact.id=c.contact_id and contact.organization_id=c.organization_id
        join lateral (select rule from jsonb_array_elements(f.ai_rules) as r(rule) where rule->>'stageId'=t.id limit 1) rules on true
        where a.organization_id=${org} and a.lead_id=${id} and a.id=${item.id} and a.state='pending'
          and s.kind='open' and t.kind='open' and t.position>s.position and f.ai_rules @> jsonb_build_array(jsonb_build_object('stageId',t.id))
          ${chatAccess ? sql`and ${chatAccess}` : sql``}
          ${profileAccess ? sql`and ${profileAccess}` : sql``}
        for update of a for share of f,s,t,c,contact`);
      if (!quote) return !!row;
      const config = funnelAiRuleSchema.safeParse(row?.rule);
      if (!config.success || !config.data.quote || missingFunnelFields(config.data,row?.ficha ?? {}).length) return false;
      quoteRule = config.data;
      return usableQuoteEvidence(tx,{org,conversation:item.conversation,evidenceId:quote.evidenceId});
    },
    afterMove:async tx=>{
      await tx.execute(sql`update funnel_ai_suggestion set state='applied',reviewed_at=now(),reviewed_by=${session.userId}
        where id=${item.id} and organization_id=${org} and lead_id=${id}`);
      if (quote && quoteRule) prepared = await recordQuoteExecution(tx,{
        org,lead:id,stage:item.toStage,conversation:item.conversation,contact:item.contact,
        rule:quoteRule,quote,draft,reviewer:session.userId,
      });
      const detail = item.nextAction ? "\nPróxima ação sugerida: "+item.nextAction : "";
      await tx.execute(sql`insert into lead_activity(id,lead_id,actor_id,kind,body)
        values(${randomUUID()},${id},${session.userId},'note',${"Sugestão da IA aplicada pela equipe. " + item.reason + detail})`);
    },
  });
  if (!moved.ok) return apiError(409,"changed","A negociação ou as regras mudaram. Atualize e revise a sugestão.");
  publish(org,{type:"pipeline.updated",data:{}});
  publish(org,{type:"conversation.updated",data:{conversation:{id:item.conversation}}});
  return quote ? Response.json({prepared}) : new Response(null,{status:204});
});
