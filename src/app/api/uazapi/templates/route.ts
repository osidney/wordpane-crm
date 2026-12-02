import { z } from "zod";
import { eq } from "drizzle-orm";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { interactiveSchema } from "@/lib/uazapi-interactive";
import { mismoOrigen } from "@/server/oauth/puerta";
import { uazEnabled } from "@/server/uazapi/settings";

const table = schema.uazapiTemplate;
const fields = { id: table.id, name: table.name, content: table.content };
const missing = () => apiError(404, "not_found", "Recurso indisponível.");
const forbidden = () => apiError(403, "invalid_origin", "Origem não autorizada.");

export const GET = withAuth(async session => {
  if (!uazEnabled()) return missing();
  const templates = await getDb().select(fields).from(table)
    .where(scoped(table.organizationId, session.organizationId)).orderBy(table.name);
  return Response.json({ templates }, { headers: { "Cache-Control": "no-store" } });
});

export const POST = withAuth(async (session, req: Request) => {
  if (!uazEnabled()) return missing();
  if (!mismoOrigen(req)) return forbidden();
  const data = await parseBody(req, z.object({name: z.string().trim().min(1).max(80), content: interactiveSchema}));
  if (!data.ok) return data.response;
  const [template] = await getDb().insert(table).values({
    id: crypto.randomUUID(), organizationId: session.organizationId, ...data.data,
  }).onConflictDoNothing().returning(fields);
  if (!template) return apiError(409, "duplicate", "Já existe um modelo com esse nome.");
  return Response.json({ template }, { status: 201 });
});

export const DELETE = withAuth(async (session, req: Request) => {
  if (!uazEnabled()) return missing();
  if (!mismoOrigen(req)) return forbidden();
  const data = await parseBody(req, z.object({ id: z.string().uuid() }));
  if (!data.ok) return data.response;
  const removed = await getDb().delete(table)
    .where(scoped(table.organizationId, session.organizationId, eq(table.id, data.data.id))).returning({ id: table.id });
  return removed.length ? new Response(null, {status: 204}) : missing();
});
