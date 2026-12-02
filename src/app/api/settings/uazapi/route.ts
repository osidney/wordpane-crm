import { mismoOrigen } from "@/server/oauth/puerta";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { UazapiError } from "@/server/uazapi/client";
import {
  configureUaz,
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
    const access = await uazCredentials(session.organizationId);
    return {
      configured: !!access,
      connected: access?.connected ?? false,
      canManage: session.role === "owner",
      name: access?.name ?? null,
      ...(session.role === "owner" ? { baseUrl: access?.baseUrl ?? null } : {}),
    };
  });
});
const config = z.object({
  baseUrl: z.string().max(512),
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
    configureUaz(session.organizationId, data.data.baseUrl, data.data.token),
  );
});
export const POST = withAuth(async (session, req: Request) => {
  if (!uazEnabled()) return unavailable();
  if (session.role !== "owner") return forbidden();
  if (!mismoOrigen(req))
    return apiError(403, "invalid_origin", "Origem não autorizada.");
  const data = await parseBody(
    req,
    z.object({ action: z.enum(["pair", "refresh"]) }),
  );
  if (!data.ok) return data.response;
  return result(() =>
    verifyUaz(session.organizationId, data.data.action === "pair"),
  );
});
export const DELETE = withAuth(async (session, req: Request) => {
  if (!uazEnabled()) return unavailable();
  if (session.role !== "owner") return forbidden();
  if (!mismoOrigen(req))
    return apiError(403, "invalid_origin", "Origem não autorizada.");
  return result(async () => {
    await removeUaz(session.organizationId);
    return { ok: true };
  });
});
