import { withAuth, apiError, parseBody } from "@/lib/api";
import {
  invitation,
  inviteFromChat,
  mayInvite,
  portalCard,
} from "@/server/customer-portal/conversation";
import { checkRateLimit } from "@/lib/rate-limit";
type Context = { params: Promise<{ id: string }> };
const denied = () =>
  apiError(
    403,
    "permission",
    "Apenas gestores autorizados podem conceder acesso.",
  );
export const GET = withAuth(async (s, _req: Request, ctx: Context) => {
  if (!mayInvite(s)) return denied();
  const card = await portalCard(s.organizationId, (await ctx.params).id);
  return card
    ? Response.json(card, { headers: { "Cache-Control": "private, no-store" } })
    : apiError(404, "unavailable", "Acesso indisponível.");
});
export const POST = withAuth(async (s, req: Request, ctx: Context) => {
  if (!mayInvite(s)) return denied();
  const parsed = await parseBody(req, invitation);
  if (!parsed.ok) return parsed.response;
  const { id } = await ctx.params;
  if (
    !checkRateLimit(
      "portal-inbox:" + s.organizationId + ":" + parsed.data.contactId,
      { max: 3, windowMs: 600000 },
    ).allowed
  )
    return apiError(429, "limit", "Aguarde dez minutos para tentar novamente.");
  const result = await inviteFromChat(s, id, parsed.data);
  return result
    ? Response.json(result)
    : apiError(
        409,
        "review",
        "Confira o cadastro, o perfil e o envio de e-mail antes de tentar novamente.",
      );
});
