import { withAuth, apiError } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { getEnv } from "@/lib/env";
import type { SessionContext } from "@/lib/auth/session";
import { FenceError } from "./api";
export function fenceRoute<A extends [Request, ...unknown[]]>(
  admin: boolean,
  handler: (s: SessionContext, ...args: A) => Promise<Response>
) {
  return withAuth(async (s, ...args: A) => {
    if (admin && !canConfigure(s.role))
      return apiError(403, "forbidden", "Acesso restrito à administração.");
    const req = args[0];
    const origin = req.headers.get("origin");
    if (
      req.method !== "GET" &&
      (req.headers.get("sec-fetch-site") === "cross-site" ||
        (origin && origin !== new URL(getEnv().APP_BASE_URL).origin))
    )
      return apiError(403, "forbidden", "Origem inválida.");
    try {
      const res = await handler(s, ...args);
      res.headers.set("Cache-Control", "private, no-store");
      return res;
    } catch (e) {
      return apiError(
        e instanceof FenceError ? e.status : 502,
        "clientfence",
        e instanceof FenceError
          ? e.message
          : "Não foi possível consultar a área de clientes."
      );
    }
  });
}
