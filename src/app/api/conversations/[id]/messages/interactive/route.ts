import { mismoOrigen } from "@/server/oauth/puerta";
import { withAuth, parseBody, apiError } from "@/lib/api";
import { interactiveSchema } from "@/lib/uazapi-interactive";
import { SendError, sendUazInteractive } from "@/server/inbox/send";
import { pausarIaTrasEnvioDeLaBandeja } from "@/server/inbox/pausa-manual";
import { uazEnabled } from "@/server/uazapi/settings";
export const POST = withAuth(
  async (session, req: Request, ctx: { params: Promise<{ id: string }> }) => {
    if (!uazEnabled())
      return apiError(404, "not_found", "Integração indisponível.");
    if (!mismoOrigen(req))
      return apiError(403, "invalid_origin", "Origem não autorizada.");
    const body = await parseBody(req, interactiveSchema);
    if (!body.ok) return body.response;
    const { id } = await ctx.params;
    try {
      const result = await sendUazInteractive(
        session.organizationId,
        id,
        body.data,
      );
      await pausarIaTrasEnvioDeLaBandeja(session.organizationId, id, session.userId, result.messageId);
      return Response.json(result, { status: 201 });
    } catch (e) {
      if (e instanceof SendError && e.buttonRejected) return apiError(422,"button_rejected",e.message);
      if (e instanceof SendError)
        return apiError(
          e.code === "sandbox_violation"
            ? 403
            : e.code === "meta_unavailable"
              ? 503
              : 422,
          e.code,
          e.message,
        );
      throw e;
    }
  },
);
