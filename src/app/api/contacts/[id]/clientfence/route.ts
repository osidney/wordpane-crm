import { eq, ne, and } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { canConfigure } from "@/lib/auth/roles";
import { parseBody } from "@/lib/api";
import { getContactById } from "@/server/contacts";
import { fenceRoute } from "@/server/clientfence/http";
import {
  service,
  binding,
  config,
  billingSuggestion,
} from "@/server/clientfence/service";
import { customer, FenceError } from "@/server/clientfence/api";
import { completeLinkedProfile } from "@/server/clientfence/enrichment";
type Context = { params: Promise<{ id: string }> };
const actions = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("search"),
    query: z.string().trim().min(2).max(120),
  }),
  z.object({
    action: z.literal("link"),
    clientId: z.number().int().positive(),
    revision: z.string().uuid(),
  }),
  z.object({
    action: z.literal("unlink"),
    clientId: z.number().int().positive(),
    revision: z.string().uuid(),
  }),
  z.object({
    action: z.literal("records"),
    kind: z.enum(["orders", "invoices", "tickets"]),
    page: z.number().int().positive().max(100000),
    query: z.string().trim().max(120).optional(),
    status: z.enum(["active","suspended","canceled","unpaid","open","closed","on_hold","pending_setup","failed_setup","failed_renew"]).optional(),
  }),
  z.object({ action: z.literal("billing") }),
  z.object({ action: z.literal("completeProfile"), clientId:z.number().int().positive(), revision:z.string().uuid(), includeChanges:z.boolean().optional() }),
]);
async function contact(org: string, id: string) {
  const r = await getContactById(org, id);
  if (!r || r.archivedAt) throw new FenceError("Contato indisponível.", 404);
}
export const GET = fenceRoute(false, async (s, _req: Request, ctx: Context) => {
  const org = s.organizationId,
    { id } = await ctx.params,
    conf = await config(org);
  if (!conf?.enabled) return Response.json({ enabled: false });
  await contact(org, id);
  const link = await binding(org, id, conf.baseUrl);
  return Response.json({
    enabled: true,
    canComplete: canConfigure(s.role),
    clientId: link?.clientId ?? null,
    revision: conf.revision,
  });
});
export const POST = fenceRoute(false, async (s, req: Request, ctx: Context) => {
  const org = s.organizationId,
    { id } = await ctx.params,
    b = await parseBody(req, actions);
  if (!b.ok) return b.response;
  await contact(org, id);
  if (b.data.action === "completeProfile") {
    if (!canConfigure(s.role)) throw new FenceError("Acesso restrito à administração.",403);
    return Response.json(await completeLinkedProfile(org,id,b.data.clientId,b.data.revision,b.data.includeChanges));
  }
  const api = await service(org),
    input = b.data,
    table = schema.clientfenceLink;
  if (input.action === "search")
    return Response.json({
      revision: api.conf.revision,
      items: await api.search(input.query),
    });
  if ("revision" in input && input.revision !== api.conf.revision)
    throw new FenceError("A conexão mudou. Reabra a área do cliente.", 409);
  if (input.action === "link") {
    const remote = customer(await api.client(input.clientId)),
      values = { baseUrl: api.conf.baseUrl, clientId: remote.id };
    const [linked] = await getDb()
      .insert(table)
      .values({ organizationId: org, contactId: id, ...values })
      .onConflictDoUpdate({
        target: table.contactId,
        set: values,
        setWhere: and(
          eq(table.organizationId, org),
          ne(table.baseUrl, api.conf.baseUrl)
        ),
      })
      .returning({ id: table.clientId });
    if (
      !linked &&
      (await binding(org, id, api.conf.baseUrl))?.clientId !== remote.id
    )
      throw new FenceError(
        "O contato já foi vinculado por outra pessoa. Reabra os detalhes.",
        409
      );
    return Response.json({ clientId: remote.id });
  }
  const link = await binding(org, id, api.conf.baseUrl);
  if (!link) throw new FenceError("Confirme o vínculo com um cliente.", 409);
  if (input.action === "unlink") {
    await getDb()
      .delete(table)
      .where(
        scoped(
          table.organizationId,
          org,
          eq(table.contactId, id),
          eq(table.baseUrl, api.conf.baseUrl),
          eq(table.clientId, input.clientId)
        )
      );
    return Response.json({ ok: true });
  }
  if (input.action === "billing") {
    if (!canConfigure(s.role))
      throw new FenceError("Acesso restrito à administração.", 403);
    return Response.json(
      billingSuggestion(await api.client(link.clientId), api.conf.documentField)
    );
  }
  return Response.json(
    await api.records(link.clientId, input.kind, input.page, input)
  );
});
