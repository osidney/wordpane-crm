import { funnelDirectory } from "@/server/funnels/settings";
import { conSesion } from "@/server/http/compartido";
import { asc, eq, sql } from "drizzle-orm";
import { stageAppearanceFields } from "./stage-appearance";
import { z } from "zod";
import { parseBody } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { publish } from "@/server/events/bus";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";


export const GET = conSesion(async (session, req: Request) => {
  const db = getDb();
  const stages = await db
    .select()
    .from(schema.pipelineStage)
    .where(scoped(schema.pipelineStage.organizationId, session.organizationId))
    .orderBy(asc(schema.pipelineStage.position));
  if (new URL(req.url).searchParams.get("include") === "funnels") {
    const funnels = await funnelDirectory(session.organizationId);
    return Response.json({stages, funnels});
  }
  return Response.json({ stages });
});

const createSchema = z.object({
  ...stageAppearanceFields,
  funnelId:z.string().optional(),
  name: z.string().trim().min(1).max(60),
});

export const POST = conSesion(async (session, req: Request) => {
  const body = await parseBody(req, createSchema);
  if (!body.ok) return body.response;

  const db = getDb();
  const funnelId = body.data.funnelId ?? (await funnelDirectory(session.organizationId))[0]?.id ?? "principal";
  const maxPos = await db
    .select({
      max: sql<number>`coalesce(max(${schema.pipelineStage.position}), -1)`,
    })
    .from(schema.pipelineStage)
    .where(scoped(schema.pipelineStage.organizationId, session.organizationId,eq(schema.pipelineStage.funnelId,funnelId)));

  const inserted = await db
    .insert(schema.pipelineStage)
    .values({
      id: newId("stage"),
      organizationId: session.organizationId,
      funnelId:funnelId,
      name: body.data.name,
      color: body.data.color,
      emoji: body.data.emoji,
      position: (maxPos[0]?.max ?? -1) + 1,
      kind: "open",
    })
    .returning();
  publish(session.organizationId, { type: "pipeline.updated", data: {} });
  return Response.json({ stage: inserted[0] }, { status: 201 });
});
