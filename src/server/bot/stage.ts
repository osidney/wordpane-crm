import { prepareQuote, readQuoteEvidence, recordQuoteExecution, usableQuoteEvidence } from "@/server/funnels/quote";
import { missingFunnelFields } from "@/lib/funnel-ai";
import { checkStageAutomation, funnelAiPolicy, guideFunnelAi, recordAutomationReason, recordFunnelSuggestion } from "@/server/funnels/ai";
import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { herramientasEfectivas } from "@/lib/agent-roles";
import { moveLeadToStage } from "@/server/leads/stage-history";

/**
 * 038 — El cerebro mueve la etapa del lead (`POST /api/bot/stage`).
 *
 * Es la acción `move_stage` que se fue con el agente incluido (036), con
 * reglas más cortas que las del dueño:
 *
 *   - Solo hacia adelante y solo a etapas abiertas. Ganada dispara la
 *     conversión a Meta y cuenta como venta; perdida exige un motivo. Las dos
 *     son decisión de una persona. Hacia atrás haría mentir al embudo.
 *   - Solo con la herramienta `etapa` encendida en el perfil: el CRM la hace
 *     cumplir, no confía en que el cerebro la respete.
 *   - Nunca sobre una conversación que una persona tomó.
 *
 * El movimiento pasa por `moveLeadToStage`, la única puerta que escribe
 * `stage_id`: misma etapa = `changed: false` y sin evento.
 */

export type EtapaDelPipeline = {
  id: string;
  name: string;
  position: number;
  kind: "open" | "won" | "lost";
};

/** Las abiertas que van después de la actual, en el orden del Pipeline. */
export function etapasSiguientes(
  stages: readonly EtapaDelPipeline[],
  currentStageId: string
): EtapaDelPipeline[] {
  const ordenadas = [...stages].sort((a, b) => a.position - b.position);
  const actual = ordenadas.findIndex((s) => s.id === currentStageId);
  if (actual < 0 || ordenadas[actual]?.kind !== "open") return [];
  return ordenadas.filter((s, i) => i > actual && s.kind === "open");
}

/**
 * La etapa que pidió el cerebro: por id, luego por nombre tal cual (sin los
 * espacios de los lados) y luego sin distinguir mayúsculas. El modelo repite
 * el nombre que vio en el contexto, y a veces lo capitaliza a su manera.
 */
export function resolverEtapa<T extends { id: string; name: string }>(
  pedida: string,
  stages: readonly T[]
): T | null {
  const limpia = pedida.trim();
  if (!limpia) return null;
  return (
    stages.find((s) => s.id === limpia) ??
    stages.find((s) => s.name.trim() === limpia) ??
    stages.find((s) => s.name.trim().toLowerCase() === limpia.toLowerCase()) ??
    null
  );
}

export type ResultadoEtapa =
  | { ok: true; changed: boolean; suggested?: boolean; lead: { id: string; stageName: string }; conversationId: string }
  | { ok: false; status: 404; code: "not_found" | "sin_lead"; message: string }
  | {
      ok: false;
      status: 409;
      code: "ai_paused" | "herramienta_apagada" | "etapa_no_permitida" | "funnel_manual" | "funnel_criteria" | "funnel_conflict";
      message: string;
    }
  | { ok: false; status: 422; code: "etapa_desconocida"; message: string };

function listaParaElModelo(stages: readonly { name: string }[]): string {
  return stages.length
    ? `Você pode mover para: ${stages.map((s) => s.name).join(", ")}.`
    : "Nenhuma etapa disponível para movimentação.";
}

export async function moverEtapaPorElCerebro(input: {
  organizationId: string;
  conversationId: string;
  stage: string;
  agentSnapshot?: import("@/lib/stage-agent").StageAgent;
}): Promise<ResultadoEtapa> {
  const db = getDb();
  const { organizationId } = input;

  const convRows = await db
    .select({
      id: schema.conversation.id,
      contactId: schema.conversation.contactId,
      ficha: schema.contact.ficha,
      aiEnabled: schema.conversation.aiEnabled,
      assignee: schema.conversation.assigneeId,
      isTest: schema.conversation.isTest,
      handoffAt: schema.conversation.handoffAt,
    })
    .from(schema.conversation)
    .innerJoin(schema.contact,and(eq(schema.contact.id,schema.conversation.contactId),eq(schema.contact.organizationId,schema.conversation.organizationId)))
    .where(
      scoped(
        schema.conversation.organizationId,
        organizationId,
        eq(schema.conversation.id, input.conversationId)
      )
    )
    .limit(1);
  const conv = convRows[0];
  if (!conv) {
    return { ok: false, status: 404, code: "not_found", message: "Conversa não encontrada" };
  }
  // Misma regla que `/api/bot/messages`: con una persona al frente, el
  // cerebro no toca la conversación.
  if (!conv.aiEnabled || conv.handoffAt) {
    return {
      ok: false,
      status: 409,
      code: "ai_paused",
      message: "A IA está pausada nesta conversa",
    };
  }

  const perfiles = await db
    .select({ tools: schema.agentProfile.tools })
    .from(schema.agentProfile)
    .where(scoped(schema.agentProfile.organizationId, organizationId))
    .limit(1);
  // Sin perfil, como sin configurar: todas encendidas.
  if (!herramientasEfectivas(perfiles[0]?.tools).includes("etapa")) {
    return {
      ok: false,
      status: 409,
      code: "herramienta_apagada",
      message: "A ferramenta de mudança de etapa está desativada no perfil do agente",
    };
  }

  const [leadRows, stages] = await Promise.all([
    db
      .select({ id: schema.lead.id, stageId: schema.lead.stageId })
      .from(schema.lead)
      .where(
        scoped(schema.lead.organizationId, organizationId, eq(schema.lead.contactId, conv.contactId), isNull(schema.lead.removedFromFunnelAt))
      )
      .limit(2),
    db
      .select({
        id: schema.pipelineStage.id,
        name: schema.pipelineStage.name,
        funnelId:schema.pipelineStage.funnelId,
        position: schema.pipelineStage.position,
        kind: schema.pipelineStage.kind,
      })
      .from(schema.pipelineStage)
      .where(scoped(schema.pipelineStage.organizationId, organizationId))
      .orderBy(asc(schema.pipelineStage.position)),
  ]);
  if (leadRows.length > 1) return { ok: false, status: 409, code: "funnel_conflict", message: "Há mais de uma negociação. Selecione o negócio no funil antes de mudar a etapa." };
  const lead = leadRows[0];
  if (!lead) {
    return { ok: false, status: 404, code: "sin_lead", message: "Este contato não tem uma oferta no funil de vendas" };
  }

  const funnel=stages.find(s=>s.id===lead.stageId)?.funnelId;
  const scopedStages=stages.filter(s=>s.funnelId===funnel);
  const siguientes = etapasSiguientes(scopedStages, lead.stageId);
  const destino = resolverEtapa(input.stage, scopedStages);
  if (!destino) {
    return {
      ok: false,
      status: 422,
      code: "etapa_desconocida",
      message: `Etapa inexistente: «${input.stage.trim()}». ${listaParaElModelo(siguientes)}`,
    };
  }

  // Pedir la etapa en la que ya está no es un error: es un reintento, o el
  // modelo confirmando. La puerta lo contesta con `changed: false`.
  if (destino.id !== lead.stageId && !siguientes.some((s) => s.id === destino.id)) {
    return {
      ok: false,
      status: 409,
      code: "etapa_no_permitida",
      message: `Não é possível mover a oferta para «${destino.name}». Selecione uma etapa aberta à frente da atual. ${listaParaElModelo(siguientes)}`,
    };
  }

  if (destino.id === lead.stageId) {
    return {ok:true,changed:false,lead:{id:lead.id,stageName:destino.name},conversationId:conv.id};
  }
  const policy = await funnelAiPolicy(organizationId,lead.stageId);
  if (policy.mode === "manual") return {ok:false,status:409,code:"funnel_manual",message:"A equipe movimenta as negociações deste funil."};
  const rule = policy.rules.find(item=>item.stageId===destino.id);
  if (!rule) return {ok:false,status:409,code:"etapa_no_permitida",message:"A etapa não está liberada para a IA neste funil."};
  const missing = missingFunnelFields(rule,conv.ficha ?? {});
  if (missing.length) return {ok:false,status:409,code:"funnel_criteria",
    message:"Confirme e registre na ficha antes de avançar: "+missing.join(", ")+ "."};
  const checks = {org:organizationId,conversation:conv.id,from:lead.stageId,to:destino.id,rule};
  const needsQuoteEvidence = rule.quote && !conv.isTest;
  const quote = needsQuoteEvidence ? await readQuoteEvidence(organizationId,conv.id) : null;
  if (needsQuoteEvidence && !quote) return {ok:false,status:409,code:"funnel_criteria",
    message:"A etapa exige um pedido de orçamento verificável na mensagem mais recente do cliente."};
  if (policy.mode === "suggest") {
    const suggested = await recordFunnelSuggestion({...checks,lead:lead.id,quote});
    return {ok:true,changed:false,suggested,lead:{id:lead.id,stageName:scopedStages.find(stage=>stage.id===lead.stageId)?.name ?? ""},conversationId:conv.id};
  }

  const draft = await prepareQuote(organizationId,conv.contactId,quote);
  const res = await moveLeadToStage({
    organizationId,
    leadId: lead.id,
    toStageId: destino.id,
    source: "bot",
    agentSnapshot: input.agentSnapshot,
    expectedStageId: lead.stageId,
    guard: async tx=>await checkStageAutomation(tx,{...checks,lead:lead.id}) &&
      (!quote || await usableQuoteEvidence(tx,{...checks,evidenceId:quote.evidenceId,originalAssignee:conv.assignee ?? null})),
    afterMove: async tx=>{
      await recordAutomationReason(tx,lead.id,rule,input.agentSnapshot?.name);
      if (quote) await recordQuoteExecution(tx,{
        ...checks,lead:lead.id,stage:destino.id,contact:conv.contactId,quote,draft,
      });
    },
    extra: { lastActivityAt: new Date() },
  });
  if (!res.ok) {
    if (res.reason === "conflict") return {ok:false,status:409,code:"funnel_conflict",message:"A negociação ou as regras mudaram. Consulte o contexto novamente."};
    // Solo si el lead o la etapa desaparecieron entre la lectura y el
    // movimiento (el dueño borró algo en ese instante).
    return { ok: false, status: 404, code: "sin_lead", message: "A oferta ou a etapa foi excluída" };
  }

  return {
    ok: true,
    changed: res.changed,
    lead: { id: res.lead.id, stageName: destino.name },
    conversationId: conv.id,
  };
}

/** Lo que el contexto le enseña al cerebro: a dónde puede mover al lead. */
export async function siguientesDelLead(
  organizationId: string, currentStageId: string, ficha: Record<string,unknown> = {},
) {
  const [stages,policy] = await Promise.all([
    getDb().select({
      id: schema.pipelineStage.id, name: schema.pipelineStage.name, position: schema.pipelineStage.position,
      kind: schema.pipelineStage.kind, funnelId: schema.pipelineStage.funnelId,
    }).from(schema.pipelineStage).where(scoped(schema.pipelineStage.organizationId,organizationId)),
    funnelAiPolicy(organizationId,currentStageId),
  ]);
  const funnel = stages.find(stage=>stage.id===currentStageId)?.funnelId;
  const following = etapasSiguientes(stages.filter(stage=>stage.funnelId===funnel), currentStageId);
  const rules = guideFunnelAi(policy,ficha,following.map(stage=>stage.id));
  const available = new Set(rules.map(rule=>rule.stageId));
  return {
    nextStages: policy.mode === "manual" ? [] : following.filter(stage=>available.has(stage.id)).map(({id,name})=>({id,name})),
    automation: {mode:policy.mode,rules},
  };
}
