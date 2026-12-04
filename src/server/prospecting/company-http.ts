import { apiError, withAuth } from "@/lib/api";
import type { SessionContext } from "@/lib/auth/session";
import { mismoOrigen } from "@/server/oauth/puerta";
import { prospectingEnabled } from "./access";
import { CompanyError } from "./company-model";

export function companyRoute<T extends unknown[]>(
  handler: (
    session: SessionContext,
    req: Request,
    ...args: T
  ) => Promise<Response>,
) {
  return withAuth(async (session, req: Request, ...args: T) => {
    if (!(await prospectingEnabled(session.organizationId)))
      return apiError(404, "disabled", "Ative o módulo de prospecção.");
    if (req.method !== "GET" && !mismoOrigen(req))
      return apiError(403, "origin", "Origem não autorizada.");
    try {
      return await handler(session, req, ...args);
    } catch (error) {
      if (error instanceof CompanyError)
        return apiError(error.status, "prospecting", error.message);
      throw error;
    }
  });
}
export type CompanyParams = { params: Promise<{ id: string }> };
export const invalidId = () =>
  apiError(404, "not_found", "Empresa não encontrada.");
