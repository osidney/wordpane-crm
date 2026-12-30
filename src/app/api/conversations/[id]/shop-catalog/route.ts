import { shopCatalogProviders } from "@/lib/shop-catalog";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { mismoOrigen } from "@/server/oauth/puerta";
import {
  linkShopDeal,
  shopDesk,
  toggleFavorite,
} from "@/server/shop-orders/assistance";
import { prepareShopShare, storePerson } from "@/server/shop-orders/shares";
type Params = { params: Promise<{ id: string }> };
const query = z.object({
  query: z.string().trim().max(160).default(""),
  connection: z.uuid().optional(),
  provider: z.enum(shopCatalogProviders).optional(),
  kind: z.enum(["store", "digital"]).default("store"),
  sort: z.enum(["all", "favorites", "popular"]).default("all"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});
const body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("favorite"),
    itemId: z.uuid(),
    favorite: z.boolean(),
  }),
  z.object({ action: z.literal("prepare"), itemId: z.uuid() }),
  z.object({
    action: z.literal("link"),
    shareId: z.uuid(),
    leadId: z.string().trim().min(1).max(128).nullable(),
  }),
]);
const missing = () =>
  apiError(404, "not_found", "Loja ou conversa indisponível.");
const headers = { "Cache-Control": "private, no-store" };
export const GET = withAuth(
  async (session, req: Request, { params }: Params) => {
    const { id } = await params,
      person = await storePerson(session, id);
    if (!person) return missing();
    const parsed = query.safeParse(
      Object.fromEntries(new URL(req.url).searchParams),
    );
    if (!parsed.success)
      return apiError(422, "filters", "Confira os filtros do catálogo.");
    return Response.json(await shopDesk(session, id, person, parsed.data), {
      headers,
    });
  },
);
export const POST = withAuth(
  async (session, req: Request, { params }: Params) => {
    if (!mismoOrigen(req) || req.headers.get("sec-fetch-site") === "cross-site")
      return apiError(403, "origin", "Origem inválida.");
    const { id } = await params,
      person = await storePerson(session, id, true);
    if (!person) return missing();
    const parsed = await parseBody(req, body);
    if (!parsed.ok) return parsed.response;
    const input = parsed.data;
    if (input.action === "favorite")
      return toggleFavorite(session, input.itemId, input.favorite);
    if (input.action === "link")
      return linkShopDeal(session, id, person, input.shareId, input.leadId);
    const prepared = await prepareShopShare(
      session.organizationId,
      session.userId,
      id,
      person,
      input.itemId,
    );
    return prepared
      ? Response.json(prepared, { headers })
      : apiError(
          409,
          "unavailable",
          "Produto indisponível. Atualize a consulta antes de enviar.",
        );
  },
);
