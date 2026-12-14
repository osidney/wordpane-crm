import { authorizeCrmRequest } from "@/server/access/authorize";
import { z } from "zod";
import { browserSessionWriteAllowed, strictBrowserAuthEnabled } from "@/lib/auth/browser-boundary";
import { requireSession, UnauthorizedError, type SessionContext } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";

const ptBr = z.locales.ptBR();

/** Respuesta de error estándar de la API interna (contrato api.md). */
export function apiError(
  status: number,
  code: string,
  message: string
): Response {
  return Response.json({ error: { code, message } }, { status });
}

/**
 * Envuelve un route handler autenticado: resuelve la sesión (401 si no hay),
 * captura errores no controlados (500 sin stack) y deja pasar Response.
 */
export function withAuth<Args extends unknown[]>(
  handler: (session: SessionContext, ...args: Args) => Promise<Response>
): (...args: Args) => Promise<Response> {
  return async (...args: Args) => {
    let session: SessionContext;
    try {
      session = await requireSession();
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        return apiError(401, "unauthorized", "Faça login para continuar.");
      }
      throw err;
    }
    try {
      const request = args[0];
      if (request instanceof Request) {
        if (strictBrowserAuthEnabled() && !browserSessionWriteAllowed(request, getEnv().APP_BASE_URL)) {
          return apiError(403, "origin", "A solicitação deve partir deste CRM.");
        }
        const denied = await authorizeCrmRequest(session, request);
        if (denied) return denied;
      }
      const response=await handler(session,...args);
      if(response.ok && request instanceof Request && ["PUT","PATCH","DELETE","POST"].includes(request.method) && new URL(request.url).pathname.startsWith("/api/settings/")){
        const {logSetting}=await import("@/server/settings/center")
        await logSetting(session,request).catch(()=>console.error("[settings] Não foi possível registrar a atividade."))
      }
      return response;
    } catch (err) {
      console.error("[api] error no controlado:", err);
      return apiError(500, "internal", "Erro interno.");
    }
  };
}

/** Parsea el body JSON con un esquema Zod; inválido → Response 422. */
export async function parseBody<T>(
  req: Request,
  schema: z.ZodType<T>
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return {
      ok: false,
      response: apiError(422, "invalid_body", "Envie um corpo de requisição em JSON válido."),
    };
  }
  const parsed = schema.safeParse(raw, { error: ptBr.localeError });
  if (!parsed.success) {
    const detail = parsed.error.issues
      .map((i) => `${i.path.join(".") || "body"}: ${i.message}`)
      .join("; ");
    return {
      ok: false,
      response: apiError(422, "invalid_body", detail),
    };
  }
  return { ok: true, data: parsed.data };
}
