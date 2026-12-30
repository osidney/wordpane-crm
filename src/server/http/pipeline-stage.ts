import { conSesion } from "@/server/http/compartido";
import { count, eq, isNull } from "drizzle-orm";
import { stageAppearanceFields } from "./stage-appearance";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { publish } from "@/server/events/bus";
import { relocateDetachedStageReferences, relocateLeadsFromStage } from "@/server/leads/stage-history";


type Params = { params: Promise<{ id: string }> };

const patchSchema = z.object({
  ...stageAppearanceFields,
  name: z.string().trim().min(1).max(60).optional(),
  position: z.number().int().min(0).optional(),
});

export const PATCH = conSesion(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const body = await parseBody(req, patchSchema);
  if (!body.ok) return body.response;

  const db = getDb();
  const updated = await db
    .update(schema.pipelineStage)
    .set(body.data)
    .where(
      scoped(
        schema.pipelineStage.organizationId,
        session.organizationId,
        eq(schema.pipelineStage.id, id)
      )
    )
    .returning();
  if (!updated[0]) return apiError(404, "not_found", "Etapa não encontrada");
  if (body.data.color !== undefined || body.data.emoji !== undefined) {
    publish(session.organizationId, { type: "pipeline.updated", data: {} });
  }
  return Response.json({ stage: updated[0] });
});

export const DELETE = conSesion(async (session, req: Request, ctx: Params) => {
  const { id } = await ctx.params;
  const url = new URL(req.url);
  const moveTo = url.searchParams.get("moveTo");

  const db = getDb();
  const rows = await db
    .select()
    .from(schema.pipelineStage)
    .where(
      scoped(
        schema.pipelineStage.organizationId,
        session.organizationId,
        eq(schema.pipelineStage.id, id)
      )
    )
    .limit(1);
  const stage = rows[0];
  if (!stage) return apiError(404, "not_found", "Etapa não encontrada");
  if (stage.kind !== "open") {
    return apiError(
      409,
      "anchor_stage",
      'As etapas de ganho e perda são fixas e não podem ser excluídas'
    );
  }

  const [hook]=await db.select({id:schema.formHook.id}).from(schema.formHook)
    .where(scoped(schema.formHook.organizationId,session.organizationId,eq(schema.formHook.entryStage,id))).limit(1);
  if(hook)return apiError(409,"stage_in_use","Esta etapa recebe oportunidades de um webhook.");
  const leadsInStage = await db
    .select({ n: count() })
    .from(schema.lead)
    .where(
      scoped(
        schema.lead.organizationId,
        session.organizationId,
        isNull(schema.lead.removedFromFunnelAt),
        eq(schema.lead.stageId, id)
      )
    );
  const n = leadsInStage[0]?.n ?? 0;

  if (n > 0) {
    if (!moveTo) {
      return apiError(
        409,
        "stage_has_leads",
        "A etapa contém ofertas. Informe ?moveTo=<etapa de destino> para movê-las."
      );
    }
    const dest = await db
      .select({ id: schema.pipelineStage.id, funnelId:schema.pipelineStage.funnelId })
      .from(schema.pipelineStage)
      .where(
        scoped(
          schema.pipelineStage.organizationId,
          session.organizationId,
          eq(schema.pipelineStage.id, moveTo)
        )
      )
      .limit(1);
    if (!dest[0] || dest[0].funnelId !== stage.funnelId || moveTo === id) {
      return apiError(422, "invalid_move_to", "Etapa destino inválida");
    }
    // Por la puerta única, un evento por lead: el embudo debe poder explicar
    // por qué treinta tarjetas cambiaron de columna el mismo minuto.
    await relocateLeadsFromStage({
      organizationId: session.organizationId,
      fromStageId: id,
      toStageId: moveTo,
      actorUserId: session.userId,
    });
  }

  await relocateDetachedStageReferences(session.organizationId, id, stage.funnelId);
  await db
    .delete(schema.pipelineStage)
    .where(
      scoped(
        schema.pipelineStage.organizationId,
        session.organizationId,
        eq(schema.pipelineStage.id, id)
      )
    );
  publish(session.organizationId, { type: "pipeline.updated", data: {} });
  return Response.json({ deleted: true, movedLeads: n });
});
