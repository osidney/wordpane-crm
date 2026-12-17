import { randomBytes } from "node:crypto";
import { checkRateLimit } from "@/lib/rate-limit";
import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { encryptSecret } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { integrationEvents } from "@/lib/integration-webhooks";
import { withApiSettingsAuth } from "@/server/api-v1/ajustes";
import { webhookDestination } from "@/server/api-v1/webhook-worker";
import { mismoOrigen } from "@/server/oauth/puerta";

const headers = { "Cache-Control": "private, no-store" };
const setup = z.object({
  name: z.string().trim().min(1).max(80),
  url: z.url().max(1000),
  events: z
    .array(z.enum(integrationEvents))
    .min(1)
    .max(integrationEvents.length),
});
const mutation = z.discriminatedUnion("action", [
  z.object({ action: z.literal("toggle"), id: z.uuid(), enabled: z.boolean() }),
  z.object({
    action: z.literal("subscriptions"),
    id: z.uuid(),
    events: setup.shape.events,
  }),
  z.object({ action: z.literal("test"), id: z.uuid() }),
  z.object({ action: z.literal("retry"), id: z.uuid() }),
]);

export const GET = withApiSettingsAuth(async (session) => {
  const sql = getSql();
  const [hooks, deliveries] = await Promise.all([
    sql`select id,name,url,events,enabled from crm_integration_hook where organization_id=${session.organizationId} order by created_at desc`,
    sql`select d.id,h.name,d.event,d.status,d.attempts,d.http_status as "httpStatus",d.created_at as "createdAt"
      from crm_integration_delivery d join crm_integration_hook h on h.id=d.hook_id
      where h.organization_id=${session.organizationId} order by d.created_at desc,d.id limit 30`,
  ]);
  return Response.json({ hooks, deliveries }, { headers });
});

export const POST = withApiSettingsAuth(async (session, req: Request) => {
  if (!mismoOrigen(req))
    return apiError(403, "origin", "Origem não autorizada.");
  const parsed = await parseBody(req, setup);
  if (!parsed.ok) return parsed.response;
  const { name, url, events } = parsed.data;
  const destination = webhookDestination(url);
  if (!destination)
    return apiError(422, "invalid_url", "Informe uma URL HTTPS pública.");
  const secret = randomBytes(32).toString("hex");
  const sql = getSql();
  const [row] = await sql.begin(async (tx) => {
    await tx`select id from organization where id=${session.organizationId} for update`;
    return tx`insert into crm_integration_hook(organization_id,name,url,secret,events)
      select ${session.organizationId},${name},${destination.href},${JSON.stringify(encryptSecret(secret))}::jsonb,${tx.array([...new Set(events)])}::text[]
      where (select count(*) from crm_integration_hook where organization_id=${session.organizationId})<20 returning id`;
  });
  if (!row)
    return apiError(409, "limit", "A empresa já tem 20 webhooks de saída.");
  return Response.json({ id: row.id, secret }, { status: 201, headers });
});

export const PATCH = withApiSettingsAuth(async (session, req: Request) => {
  if (!mismoOrigen(req))
    return apiError(403, "origin", "Origem não autorizada.");
  const parsed = await parseBody(req, mutation);
  if (!parsed.ok) return parsed.response;
  const input = parsed.data;
  const sql = getSql();
  if (
    input.action === "test" &&
    !checkRateLimit("hook-test:" + session.organizationId, {
      max: 6,
      windowMs: 60000,
    }).allowed
  )
    return apiError(
      429,
      "rate",
      "Aguarde um minuto antes de enviar outro teste.",
    );
  const [result] =
    input.action === "subscriptions"
      ? await sql`update crm_integration_hook set events=${sql.array([...new Set(input.events)])}::text[] where organization_id=${session.organizationId} and id=${input.id} returning id`
      : input.action === "test"
        ? await sql`insert into crm_integration_delivery(hook_id,event,record_id,data) select id,'integration.test',gen_random_uuid()::text,'{"test":true}'::jsonb from crm_integration_hook where id=${input.id} and organization_id=${session.organizationId} and enabled returning id`
        : input.action === "toggle"
          ? await sql`update crm_integration_hook set enabled=${input.enabled} where id=${input.id} and organization_id=${session.organizationId} returning id`
          : await sql`update crm_integration_delivery d set status='pending',attempts=0,next_attempt=now(),lease=null from crm_integration_hook h
        where d.id=${input.id} and h.id=d.hook_id and h.organization_id=${session.organizationId} and d.status='failed' and h.enabled returning d.id`;
  return result
    ? new Response(null, { status: 204 })
    : apiError(404, "not_found", "Registro indisponível para essa operação.");
});
