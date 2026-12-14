import { syncModes, syncPolicy } from "@/lib/uaz-sync";
import { revokeSync, saveSync, syncGrants, syncOptions } from "@/server/uazapi/sync";
import { allowedConnections } from "@/server/channels/connection-access";
import { mismoOrigen } from "@/server/oauth/puerta";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { UazapiError } from "@/server/uazapi/client";
import {
  configureUaz,
  configureUazGroups,
  listUazAccounts,
  removeUaz,
  uazCredentials,
  uazEnabled,
  verifyUaz,
} from "@/server/uazapi/settings";

export const dynamic = "force-dynamic";
function unavailable() {
  return apiError(404, "not_found", "Integração indisponível.");
}
function forbidden() {
  return apiError(
    403,
    "forbidden",
    "Somente o proprietário pode configurar o WhatsApp.",
  );
}
async function result(action: () => Promise<unknown>) {
  try {
    return Response.json(await action(), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (e) {
    if (e instanceof UazapiError)
      return apiError(e.status, "uazapi", e.message);
    // Drizzle errors can contain SQL parameters. Do not emit credentials or raw upstream replies.
    return apiError(
      500,
      "uazapi",
      "Não foi possível salvar a configuração. Confira se a instância pertence a outra organização.",
    );
  }
}
export const GET = withAuth(async (session) => {
  if (!uazEnabled()) return unavailable();
  return result(async () => {
    const accounts = await allowedConnections(session,await listUazAccounts(session.organizationId),account=>"whatsapp:"+account.key);
    const summary = accounts.find(a => a.connected) ?? accounts[0];
    const access = session.role === "owner" && summary ? await uazCredentials(session.organizationId, summary.key) : null;
    return {
      accounts,
      configured: !!summary,
      connected: summary?.connected ?? false,
      canManage: session.role === "owner",
      name: summary?.name ?? null,
      ...(session.role === "owner" ? { baseUrl: access?.baseUrl ?? null } : {}),
    };
  });
});
const config = z.object({
  baseUrl: z.string().max(512),
  mode: syncModes.optional(),
  account: z.string().min(1).max(80).optional(),
  token: z.string().trim().min(8).max(512),
});
export const PUT = withAuth(async (session, req: Request) => {
  if (!uazEnabled()) return unavailable();
  if (session.role !== "owner") return forbidden();
  if (!mismoOrigen(req))
    return apiError(403, "invalid_origin", "Origem não autorizada.");
  const data = await parseBody(req, config);
  if (!data.ok) return data.response;
  return result(() =>
    configureUaz(session.organizationId, data.data.baseUrl, data.data.token, data.data.mode, data.data.account),
  );
});
export const POST = withAuth(async (session, req: Request) => {
  if (!uazEnabled()) return unavailable();
  if (session.role !== "owner") return forbidden();
  if (!mismoOrigen(req))
    return apiError(403, "invalid_origin", "Origem não autorizada.");
  const data = await parseBody(
    req,
    z.union([
      z.object({ action: z.enum(["pair", "refresh"]), key: z.string().max(80).optional() }),
      z.object({action:z.literal("grants"),key:z.string().min(1).max(80),query:z.string().trim().max(100),page:z.number().int().min(1).max(10000000)}),
      z.object({action:z.literal("syncOptions"),key:z.string().min(1).max(80)}),
      z.object({action:z.literal("sync"),key:z.string().min(1).max(80),policy:syncPolicy,disableGroups:z.boolean().optional()}),
      z.object({action:z.literal("revoke"),key:z.string().min(1).max(80),id:z.string().min(1).max(128)}),
      z.object({ action: z.literal("groups"), key: z.string().min(1).max(80), enabled: z.boolean() }),
    ]),
  );
  if (!data.ok) return data.response;
  const request = data.data;
  if(request.action==="grants") return result(()=>syncGrants(session.organizationId,request.key,request.query,request.page));
  if(request.action==="syncOptions") return result(()=>syncOptions(session.organizationId,request.key));
  if(request.action==="sync") return result(()=>saveSync(session.organizationId,request.key,request.policy,request.disableGroups));
  if(request.action==="revoke") return result(()=>revokeSync(session.organizationId,request.key,request.id));
  return result(() => request.action === "groups"
    ? configureUazGroups(session.organizationId, request.key, request.enabled)
    : verifyUaz(session.organizationId, request.action === "pair", request.key));
});
export const DELETE = withAuth(async (session, req: Request) => {
  if (!uazEnabled()) return unavailable();
  if (session.role !== "owner") return forbidden();
  if (!mismoOrigen(req))
    return apiError(403, "invalid_origin", "Origem não autorizada.");
  return result(async () => {
    await removeUaz(session.organizationId, new URL(req.url).searchParams.get("account") ?? undefined);
    return { ok: true };
  });
});
