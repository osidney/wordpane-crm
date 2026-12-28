import { z } from "zod";
import { canUseModule } from "@/lib/auth/crm-access";
import { canReadContact } from "@/server/access/scope";
import { apiError, withAuth } from "@/lib/api";
import type { SessionContext } from "@/lib/auth/session";
import { mismoOrigen } from "@/server/oauth/puerta";
import { proposalsEnabled } from "./access";
import { ProposalError } from "./service";

export type ProposalParams = { params: Promise<{ id: string }> };
export const requireId = (value: string) => {
  if (!z.uuid().safeParse(value).success)
    throw new ProposalError("Registro não encontrado.", 404);
  return value;
};
export async function checkProposalContact(s: SessionContext, contactId: string, leadId?: string) {
  if (leadId && !canUseModule(s, "pipeline"))
    throw new ProposalError("Você precisa de acesso aos funis para selecionar a negociação.", 403);
  if (!await canReadContact(s, contactId))
    throw new ProposalError("Contato não encontrado.", 404);
}

export function documentRoute<T extends unknown[]>(
  handler: (s: SessionContext, req: Request, ...args: T) => Promise<Response>,
) {
  return withAuth(async (s, req: Request, ...args: T) => {
    if (!(await proposalsEnabled(s.organizationId)))
      return apiError(404, "disabled", "Módulo de propostas desativado.");
    if (req.method !== "GET" && !mismoOrigen(req))
      return apiError(403, "origin", "Origem não autorizada.");
    try {
      if (!canUseModule(s, "proposals", req.method !== "GET"))
        return apiError(403, "forbidden", "Acesso às propostas indisponível.");
      const res = await handler(s, req, ...args);
      res.headers.set("Cache-Control", "private, no-store");
      return res;
    } catch (error) {
      if (error instanceof ProposalError)
        return apiError(error.status, "proposal", error.message);
      // Erros do banco podem carregar o conteúdo do documento.
      return apiError(500, "proposal", "Não foi possível concluir a operação.");
    }
  });
}
