import { z } from "zod";
import { apiError, parseBody } from "@/lib/api";
import { integrationAllows } from "@/lib/integration-permissions";
import { proposalInput } from "@/lib/proposals";
import { withApiKey } from "@/server/api-v1/handler";
import { proposalsEnabled } from "@/server/proposals/access";
import { listProposals, ProposalError, saveProposal } from "@/server/proposals/service";

const disabled = () => apiError(404, "disabled", "Ative o módulo de propostas.");
const headers = { "Cache-Control": "private, no-store" };

export const GET = withApiKey("read", async (session, req: Request) => {
  if (!await proposalsEnabled(session.organizationId)) return disabled();
  const params = new URL(req.url).searchParams;
  const query = z.object({ leadId: z.string().min(1).max(150).optional(), contactId: z.string().max(150).optional(), limit: z.coerce.number().int().min(1).max(100).default(30) })
    .safeParse(Object.fromEntries(params));
  if (!query.success) return apiError(422, "filter", "Confira os filtros de propostas.");
  const showDeals = integrationAllows(session.integrationScopes, "/api/v1/leads", "GET");
  if (query.data.leadId && !showDeals) return apiError(403, "insufficient_scope", "Permita a leitura dos funis de vendas.");
  const items = await listProposals(session.organizationId, query.data.contactId ?? null, query.data.limit, { showDeals, leadId: query.data.leadId });
  return Response.json({ items }, { headers });
});

export const POST = withApiKey("operate", async (session, req: Request) => {
  if (!await proposalsEnabled(session.organizationId)) return disabled();
  if (!integrationAllows(session.integrationScopes, "/api/v1/contacts", "GET")) {
    return apiError(403, "insufficient_scope", "Permita a leitura de Contatos para vincular o cliente ao rascunho.");
  }
  const body = await parseBody(req, proposalInput);
  if (!body.ok) return body.response;
  if (body.data.leadId && !integrationAllows(session.integrationScopes, "/api/v1/leads", "GET"))
    return apiError(403, "insufficient_scope", "Permita a leitura dos funis de vendas.");
  try {
    const { proposal } = await saveProposal(session.organizationId, session.userId, body.data);
    return Response.json({ id: proposal.id, status: "draft" }, { status: 201, headers });
  } catch (error) {
    if (error instanceof ProposalError) return apiError(error.status, "proposal", error.message);
    return apiError(500,"proposal","Não foi possível salvar a proposta.");
  }
});
