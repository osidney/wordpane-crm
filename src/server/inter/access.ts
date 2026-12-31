import { z } from "zod";
import { apiError, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { getSessionOrNull, type SessionContext } from "@/lib/auth/session";
import { getEnv } from "@/lib/env";
import { commerceAdmin } from "@/server/commerce-access";
import { interEnabled } from "./flag";
import { InterError } from "./client";

export class InterProblem extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}
export async function interPageAccess() {
  const session = await getSessionOrNull();
  return session && canUseModule(session, "finance") && (await interEnabled(session.organizationId))
    ? session
    : null;
}
export function result(body: unknown) {
  return Response.json(body, { headers: { "Cache-Control": "private, no-store" } });
}
export async function input(req: Request, limit = 8192) {
  const reader = req.body?.getReader();
  if (!reader || Number(req.headers.get("content-length")) > limit)
    throw new InterProblem("Dados ausentes ou acima do limite.");
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if ((size += value.length) > limit) {
      await reader.cancel();
      throw new InterProblem("Dados acima do limite.", 413);
    }
    parts.push(value);
  }
  try {
    return JSON.parse(Buffer.concat(parts).toString("utf8")) as unknown;
  } catch {
    throw new InterProblem("Dados inválidos.");
  }
}
export function interRoute<T extends [Request, ...unknown[]]>(
  handler: (s: SessionContext, ...args: T) => Promise<Response>,
) {
  return withAuth(async (s, ...args: T) => {
    try {
      const req = args[0],
        write = req.method !== "GET";
      if (
        !canUseModule(s, "finance", write) ||
        (new URL(req.url).pathname.startsWith("/api/settings/") && !commerceAdmin(s))
      )
        return apiError(403, "forbidden", "Seu perfil não permite esta operação financeira.");
      if (
        write &&
        (req.headers.get("sec-fetch-site") === "cross-site" ||
          (req.headers.has("origin") && req.headers.get("origin") !== new URL(getEnv().APP_BASE_URL).origin))
      )
        return apiError(403, "forbidden", "Origem inválida.");
      if (!(await interEnabled(s.organizationId)))
        return apiError(404, "disabled", "Ative o módulo Banco Inter Empresas nas configurações.");
      return await handler(s, ...args);
    } catch (e) {
      if (e instanceof InterProblem || e instanceof InterError)
        return apiError(e.status >= 400 && e.status < 600 ? e.status : 502, "inter", e.message);
      if (e instanceof z.ZodError)
        return apiError(400, "invalid", "Confira os dados informados e os campos obrigatórios.");
      return apiError(
        500,
        "inter",
        "Não foi possível concluir a operação. Consulte o histórico antes de tentar novamente.",
      );
    }
  });
}
