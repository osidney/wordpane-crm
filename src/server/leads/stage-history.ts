import { and, asc, eq, isNull, ne, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import type { LossReason, StageChangeSource } from "@/lib/types";
import { reportStageChange } from "@/server/attribution/conversions";

/**
 * La ÚNICA puerta que escribe `lead.stage_id`.
 *
 * Regla dura: mover un lead y registrar el movimiento son
 * la misma operación, en la misma transacción. Hoy hay cuatro caminos que
 * cambian de etapa (el dueño arrastra, la agenda avanza al reservar, el cerebro
 * por `POST /api/bot/stage`, la reubicación al borrar una etapa); si cada uno copiara el "anota el evento",
 * el quinto que alguien agregue lo olvidaría. Y olvidarlo NO truena: solo hace
 * que las gráficas mientan meses después.
 *
 * Un unit test de vigilancia (`tests/unit/stage-history-guard.test.ts`) escanea
 * `src/` y falla si aparece una escritura de `stageId` fuera de este archivo.
 * No lo "arregles" moviendo el UPDATE a otro lado: es un guardarraíl.
 */

export type StageTransaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

type LeadRow = typeof schema.lead.$inferSelect;

export type MoveResult =
  | { ok: true; lead: LeadRow; changed: boolean }
  | {
      ok: false;
      reason: "lead_not_found" | "stage_not_found" | "loss_reason_required" | "conflict";
    };

export type MoveInput = {
  agentSnapshot?: import("@/lib/stage-agent").StageAgent;
  expectedStageId?: string;
  guard?: (tx: StageTransaction) => Promise<boolean>;
  afterMove?: (tx: StageTransaction) => Promise<void>;
  transfer?:boolean;
  organizationId: string;
  leadId: string;
  toStageId: string;
  /** Posición dentro de la columna destino. */
  position?: number;
  /** Quién lo movió; NULL cuando no fue una persona. */
  actorUserId?: string | null;
  source: StageChangeSource;
  /** Obligatorio al ENTRAR a una etapa perdida. */
  lossReason?: LossReason | null;
  lossNote?: string | null;
  /** Por defecto, ahora. */
  occurredAt?: Date;
  /**
   * Otros campos del lead que se escriben en el MISMO update. Existe para que
   * el PATCH del Pipeline no tenga que hacer dos viajes cuando el dueño mueve
   * la tarjeta y toca el monto en la misma acción.
   */
  extra?: Record<string, unknown>;
};

export async function moveLeadToStage(input: MoveInput): Promise<MoveResult> {
  const db = getDb();
  const occurredAt = input.occurredAt ?? new Date();

  // 016: se anota aquí dentro y se reporta a Meta DESPUÉS del commit. Una
  // llamada de red dentro de la transacción la mantendría abierta mientras
  // Meta piensa, y una conversión jamás vale una transacción larga.
  let toStageKind: "open" | "won" | "lost" | null = null;

  const result = await db.transaction(async (tx) => {
    const leadRows = await tx
      .select({ lead: schema.lead, stage: schema.pipelineStage })
      .from(schema.lead)
      .leftJoin(
        schema.pipelineStage,
        eq(schema.lead.stageId, schema.pipelineStage.id)
      )
      .where(
        scoped(
          schema.lead.organizationId,
          input.organizationId,
          isNull(schema.lead.removedFromFunnelAt),
          eq(schema.lead.id, input.leadId)
        )
      )
      .limit(1)
      .for("update", {of:schema.lead});

    const current = leadRows[0];
    if (!current) return { ok: false as const, reason: "lead_not_found" as const };

    const targetRows = await tx
      .select()
      .from(schema.pipelineStage)
      .where(
        scoped(
          schema.pipelineStage.organizationId,
          input.organizationId,
          eq(schema.pipelineStage.id, input.toStageId)
        )
      )
      .limit(1);

    const target = targetRows[0];
    if (!target || (current.stage?.funnelId !== target.funnelId && !(input.transfer && target.kind==="open"))) return { ok: false as const, reason: "stage_not_found" as const };

    if ((input.expectedStageId && current.lead.stageId !== input.expectedStageId) ||
        (input.guard && !await input.guard(tx))) return {ok:false as const,reason:"conflict" as const};
    const changed = current.lead.stageId !== target.id;
    toStageKind = target.kind;

    // El motivo se exige al ENTRAR a la etapa perdida. Reordenar una tarjeta
    // que ya estaba ahí no vuelve a preguntar.
    if (changed && target.kind === "lost" && !input.lossReason) {
      return { ok: false as const, reason: "loss_reason_required" as const };
    }

    const updated = await tx
      .update(schema.lead)
      .set({
        ...(input.extra ?? {}),
        stageId: target.id,
        ...(input.position !== undefined ? { position: input.position } : {}),
        updatedAt: new Date(),
      })
      .where(
        scoped(
          schema.lead.organizationId,
          input.organizationId,
          isNull(schema.lead.removedFromFunnelAt),
          eq(schema.lead.id, input.leadId)
        )
      )
      .returning();

    const leadRow = updated[0];
    if (!leadRow) return { ok: false as const, reason: "lead_not_found" as const };

    if (changed) {
      await tx.insert(schema.leadStageEvent).values({
        id: newId("leadStageEvent"),
        organizationId: input.organizationId,
        leadId: leadRow.id,
        contactId: leadRow.contactId,
        fromStageId: current.stage?.id ?? null,
        fromStageName: current.stage?.name ?? null,
        toStageId: target.id,
        toStageName: target.name,
        toStageKind: target.kind,
        occurredAt,
        actorUserId: input.actorUserId ?? null,
        source: input.source,
        agentSnapshot: input.source === "bot" ? input.agentSnapshot ?? null : null,
        approximate: false,
        lossReason: target.kind === "lost" ? input.lossReason ?? null : null,
        lossNote: target.kind === "lost" ? input.lossNote ?? null : null,
      });
    }

    if (changed && input.afterMove) await input.afterMove(tx);
    return { ok: true as const, lead: leadRow, changed };
  });

  // 016 — Atribución: si esta instancia la tiene encendida, entrar a la etapa
  // que el negocio marcó como "lead calificado" o a una etapa ganada se le
  // reporta a Meta. Best-effort y ya fuera de la transacción: un fallo aquí
  // jamás puede costar el movimiento del lead, que ya está en firme.
  if (result.ok && result.changed && toStageKind !== null) {
    await reportStageChange({
      organizationId: input.organizationId,
      leadId: result.lead.id,
      contactId: result.lead.contactId,
      toStageId: result.lead.stageId,
      toStageKind,
    });
  }

  return result;
}

/**
 * Evento de nacimiento del lead. Sin él, el embudo no tendría de dónde arrancar
 * y "prospectos que entraron" no podría contarse desde la bitácora.
 *
 * Best-effort a propósito: quien lo llama viene de crear un lead (a veces desde
 * la ingesta de un mensaje de WhatsApp), y un fallo aquí jamás debe tumbar esa
 * ruta. El lead sin evento aparecería con su fecha de creación de todos modos.
 */
export async function recordLeadCreated(input: {
  organizationId: string;
  leadId: string;
  contactId: string;
  stageId: string;
  occurredAt?: Date;
  actorUserId?: string | null;
  source?: StageChangeSource;
}, db: Pick<ReturnType<typeof getDb>, "select" | "insert"> = getDb()): Promise<void> {
  const stage = await db
    .select({
      id: schema.pipelineStage.id,
      name: schema.pipelineStage.name,
      kind: schema.pipelineStage.kind,
    })
    .from(schema.pipelineStage)
    .where(
      scoped(
        schema.pipelineStage.organizationId,
        input.organizationId,
        eq(schema.pipelineStage.id, input.stageId)
      )
    )
    .limit(1);

  const s = stage[0];
  if (!s) return;

  await db.insert(schema.leadStageEvent).values({
    id: newId("leadStageEvent"),
    organizationId: input.organizationId,
    leadId: input.leadId,
    contactId: input.contactId,
    fromStageId: null,
    fromStageName: null,
    toStageId: s.id,
    toStageName: s.name,
    toStageKind: s.kind,
    occurredAt: input.occurredAt ?? new Date(),
    actorUserId: input.actorUserId ?? null,
    source: input.source ?? "sistema",
    approximate: false,
    // Un lead no puede nacer perdido: el CHECK de la base lo permitiría solo
    // con motivo, y aquí nunca hay uno que capturar.
    lossReason: null,
    lossNote: null,
  });
}

/**
 * Reubicación masiva al eliminar una etapa. Un evento por lead: el embudo debe
 * poder explicar por qué 30 tarjetas cambiaron de columna el mismo minuto.
 */
export async function relocateLeadsFromStage(input: {
  organizationId: string;
  fromStageId: string;
  toStageId: string;
  actorUserId?: string | null;
}): Promise<number> {
  const db = getDb();
  const leads = await db
    .select({ id: schema.lead.id })
    .from(schema.lead)
    .where(
      scoped(
        schema.lead.organizationId,
        input.organizationId,
        isNull(schema.lead.removedFromFunnelAt),
        eq(schema.lead.stageId, input.fromStageId)
      )
    )
    .orderBy(asc(schema.lead.position));

  const stageRows = await db
    .select({ name: schema.pipelineStage.name })
    .from(schema.pipelineStage)
    .where(
      scoped(
        schema.pipelineStage.organizationId,
        input.organizationId,
        eq(schema.pipelineStage.id, input.fromStageId)
      )
    )
    .limit(1);
  const fromName = stageRows[0]?.name ?? "uma etapa excluída";

  let moved = 0;
  for (const l of leads) {
    const res = await moveLeadToStage({
      organizationId: input.organizationId,
      leadId: l.id,
      toStageId: input.toStageId,
      actorUserId: input.actorUserId ?? null,
      source: "sistema",
      // Si el destino resulta ser la etapa perdida, el motivo no se puede
      // inventar pero tampoco puede faltar: se registra lo que de verdad pasó.
      lossReason: "otro",
      lossNote: `Movido após a exclusão da etapa "${fromName}"`,
    });
    if (res.ok) moved += 1;
  }
  return moved;
}

/** El último motivo de pérdida registrado de un lead, si lo hay. */
export async function lastLossReason(
  organizationId: string,
  leadId: string
): Promise<{ reason: LossReason; note: string | null; at: Date } | null> {
  const db = getDb();
  const rows = await db
    .select({
      lossReason: schema.leadStageEvent.lossReason,
      lossNote: schema.leadStageEvent.lossNote,
      occurredAt: schema.leadStageEvent.occurredAt,
    })
    .from(schema.leadStageEvent)
    .where(
      scoped(
        schema.leadStageEvent.organizationId,
        organizationId,
        and(
          eq(schema.leadStageEvent.leadId, leadId),
          eq(schema.leadStageEvent.toStageKind, "lost")
        )
      )
    )
    .orderBy(asc(schema.leadStageEvent.occurredAt))
    .limit(50);

  const last = rows.filter((r) => r.lossReason).at(-1);
  if (!last?.lossReason) return null;
  return {
    reason: last.lossReason,
    note: last.lossNote,
    at: last.occurredAt,
  };
}

// Ao excluir uma etapa, a chave estrangeira dos registros já retirados do
// funil precisa de um destino. O histórico conserva a etapa original.
export async function relocateDetachedStageReferences(org: string, stageId: string, funnelId: string) {
  const db = getDb();
  const stage = schema.pipelineStage;
  const [dest] = await db.select({ id: stage.id }).from(stage)
    .where(scoped(stage.organizationId, org, eq(stage.funnelId, funnelId), ne(stage.id, stageId)))
    .orderBy(asc(stage.position)).limit(1);
  if (!dest) return;
  await db.update(schema.lead).set({ stageId: dest.id })
    .where(scoped(schema.lead.organizationId, org, eq(schema.lead.stageId, stageId), isNotNull(schema.lead.removedFromFunnelAt)));
}

// A decisão do gestor, o recibo da proposta e o evento do funil precisam
// compartilhar a transação externa, inclusive quando ela falha após o avanço.
export async function advanceManagedProposal(
  tx: import("postgres").TransactionSql,
  org: string,
  proposalId: string,
  leadId: string,
  target: string,
  agent: import("@/lib/stage-agent").StageAgent,
) {
  const [entry] = await tx`
    select l.contact_id,s.id as origin,s.name as old_name,t.name as new_name
    from crm_proposal p
    join contact c on c.organization_id=p.organization_id and c.id=p.contact_id and c.archived_at is null
    join lead l on l.organization_id=c.organization_id and l.contact_id=c.id and l.removed_from_funnel_at is null
    join pipeline_stage s on s.id=l.stage_id and s.organization_id=l.organization_id
    join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id and f.ai_mode='automatic'
    join pipeline_stage t on t.id=f.ai_accepted_stage and t.organization_id=f.organization_id and t.funnel_id=f.id
    where p.organization_id=${org} and p.id=${proposalId} and p.status='accepted'
    and p.accepted_at>=l.created_at
    and exists(select from settings_module m where m.organization_id=p.organization_id and m.module='proposals')
    and not exists(select from lead other where other.organization_id=l.organization_id and other.contact_id=l.contact_id and other.removed_from_funnel_at is null and other.id<>l.id)
    and l.id=${leadId} and t.id=${target} and s.kind='open' and t.kind='open' and t.position>s.position
    and not exists(select from conversation v where v.organization_id=c.organization_id and v.contact_id=c.id and (v.is_test or v.crm_confidential))
    for update of l for share of p,c,s,t,f`;
  if (!entry) return false;
  const [receipt] = await tx`insert into funnel_proposal_stage_receipt(organization_id,proposal_id)
    values(${org},${proposalId}) on conflict do nothing returning proposal_id`;
  if (!receipt) return false;
  await tx`update lead set stage_id=${target},updated_at=now() where organization_id=${org} and id=${leadId}`;
  await tx`insert into lead_stage_event(id,organization_id,lead_id,contact_id,from_stage_id,from_stage_name,to_stage_id,to_stage_name,to_stage_kind,occurred_at,source,agent_snapshot,approximate)
    values(${newId("leadStageEvent")},${org},${leadId},${entry.contact_id},${entry.origin},${entry.old_name},${target},${entry.new_name},'open',now(),'bot',${JSON.stringify(agent)}::text::jsonb,false)`;
  await tx`insert into lead_activity(id,lead_id,kind,body)
    values(gen_random_uuid(),${leadId},'note','Etapa atualizada pelo gestor após aceite da proposta pelo cliente.')`;
  return true;
}
