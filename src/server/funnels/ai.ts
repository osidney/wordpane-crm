import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import type { QuoteEvidence } from "@/server/funnels/quote";
import type { StageTransaction } from "@/server/leads/stage-history";
import { getSql } from "@/lib/db";
import { missingFunnelFields, type FunnelAiConfig, type FunnelAiRule } from "@/lib/funnel-ai";

type Policy = { mode: FunnelAiConfig["mode"]; rules: FunnelAiRule[] };
export async function funnelAiPolicy(org: string, stage: string): Promise<Policy> {
  const [row] = await getSql()<Policy[]>`
    select f.ai_mode as mode,f.ai_rules as rules from sales_funnel f
    join pipeline_stage s on s.organization_id=f.organization_id and s.funnel_id=f.id
    where f.organization_id=${org} and s.id=${stage}`;
  return row ?? { mode:"manual", rules:[] };
}

export async function updateFunnelAi(org: string,id: string,config: FunnelAiConfig) {
  return getSql().begin(async tx=>{
    const [funnel] = await tx`select id from sales_funnel where organization_id=${org} and id=${id} for update`;
    if (!funnel) return "missing";
    const stages = [...new Set([...config.rules.map(rule=>rule.stageId),...(config.acceptedStage ? [config.acceptedStage] : [])])];
    if (stages.length) {
      const valid = await tx`select id from pipeline_stage where organization_id=${org}
        and funnel_id=${id} and kind='open' and id=any(${tx.array(stages)}::text[])`;
      if (valid.length !== stages.length) return "stage";
    }
    const [saved] = await tx`update sales_funnel set ai_mode=${config.mode},ai_rules=${JSON.stringify(config.rules)}::text::jsonb,ai_accepted_stage=${config.acceptedStage ?? null}
      where organization_id=${org} and id=${id} returning id`;
    return saved ? "ok" : "missing";
  });
}

export function funnelAiReason(rule: FunnelAiRule) {
  return "Campos disponíveis na ficha: " + rule.fields.join(", ") + ".";
}

export async function recordFunnelSuggestion(input: {
  org: string; lead: string; conversation: string; from: string; to: string; rule: FunnelAiRule; quote?: QuoteEvidence | null;
}) {
  const {org,lead,conversation,from,to,rule,quote} = input;
  const pg = getSql();
  const [row] = await pg`
    insert into funnel_ai_suggestion(organization_id,lead_id,conversation_id,from_stage,to_stage,evidence_id,reason,next_action,quote)
    select l.organization_id,l.id,c.id,${from},${to},e.id,${funnelAiReason(rule)},${rule.nextAction || null},
      ${quote ? JSON.stringify({productId:quote.productId,productName:quote.productName}) : null}::text::jsonb
    from lead l join conversation c on c.id=${conversation} and c.organization_id=l.organization_id and c.contact_id=l.contact_id
    join pipeline_stage s on s.id=l.stage_id and s.organization_id=l.organization_id
    join pipeline_stage t on t.id=${to} and t.organization_id=s.organization_id and t.funnel_id=s.funnel_id
    join sales_funnel f on f.id=s.funnel_id and f.organization_id=s.organization_id and f.ai_mode='suggest'
    left join lateral (select id from message where organization_id=l.organization_id and conversation_id=c.id and direction='in'
        order by created_at desc,id desc limit 1) e on true
    where l.id=${lead} and l.organization_id=${org} and l.stage_id=${from} and l.removed_from_funnel_at is null
      and not exists (select 1 from lead sibling where sibling.organization_id=l.organization_id
        and sibling.contact_id=l.contact_id and sibling.id<>l.id and sibling.removed_from_funnel_at is null)
      and c.ai_enabled and c.handoff_at is null and s.kind='open' and t.kind='open' and t.position>s.position
      and f.ai_rules @> ${JSON.stringify([rule])}::text::jsonb
      and (${quote?.evidenceId ?? null}::text is null or
        (e.id=${quote?.evidenceId ?? null} and not c.is_test and not c.archived))
    on conflict do nothing returning id`;
  return Boolean(row);
}

export function guideFunnelAi(policy: Policy, ficha: Record<string, unknown>, stageIds: string[]) {
  return policy.rules.filter(rule=>stageIds.includes(rule.stageId)).map(rule=>({
    stageId:rule.stageId, required:rule.fields, missing:missingFunnelFields(rule,ficha), nextAction:rule.nextAction ?? null,
    ...(rule.quote ? {quote:{description:"Use esta etapa quando o cliente solicitar um orçamento. O CRM pode preparar a tarefa comercial e um rascunho para revisão."}} : {}),
  }));
}

export async function checkStageAutomation(tx: StageTransaction, input: {
  org: string; lead: string; conversation: string; from: string; to: string; rule: FunnelAiRule;
}) {
  const {org,conversation,from,to,rule} = input;
  const [row] = await tx.execute<{ficha: Record<string,unknown> | null}>(sql`
    select contact.ficha from pipeline_stage s
    join pipeline_stage t on t.id=${to} and t.organization_id=s.organization_id and t.funnel_id=s.funnel_id
    join sales_funnel f on f.id=s.funnel_id and f.organization_id=s.organization_id and f.ai_mode='automatic'
    join conversation c on c.id=${conversation} and c.organization_id=s.organization_id
    join contact on contact.id=c.contact_id and contact.organization_id=c.organization_id
    join lead selected on selected.id=${input.lead} and selected.organization_id=s.organization_id
      and selected.stage_id=s.id and selected.contact_id=c.contact_id and selected.removed_from_funnel_at is null
    where not exists (select 1 from lead sibling where sibling.organization_id=s.organization_id
      and sibling.contact_id=c.contact_id and sibling.id<>selected.id and sibling.removed_from_funnel_at is null)
      and s.id=${from} and s.organization_id=${org} and c.ai_enabled and c.handoff_at is null
      and s.kind='open' and t.kind='open' and t.position>s.position and f.ai_rules @> ${JSON.stringify([rule])}::text::jsonb
    for share of f,c,contact,s,t
  `);
  return !!row && missingFunnelFields(rule,row.ficha ?? {}).length === 0;
}

export async function recordAutomationReason(tx: StageTransaction, lead: string, rule: FunnelAiRule, agentName?: string) {
  const detail = rule.nextAction ? "\nPróxima ação sugerida: " + rule.nextAction : "";
  await tx.execute(sql`insert into lead_activity(id,lead_id,kind,body)
    values(${randomUUID()},${lead},'note',${(agentName ? "Avanço automático por " + agentName + " (IA). " : "Avanço automático pela IA. ") + funnelAiReason(rule) + detail})`);
}
