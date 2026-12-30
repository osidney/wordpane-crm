import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { FoodError } from "@/lib/food";
import { checkRateLimit } from "@/lib/rate-limit";
import { foodDesk, foodDraftSchema, foodOrderList, prepareFoodDraft } from "@/server/food/conversation";
import { mismoOrigen } from "@/server/oauth/puerta";

type Params = { params: Promise<{ id: string }> };
const headers = { "Cache-Control": "private, no-store" };
const missing = () => apiError(404, "not_found", "Conversa, cardápio ou pedido indisponível.");
const query = z.union([
  z.object({ view: z.literal("orders") }).strict(),
  z.object({ shop: z.uuid().optional(), order: z.uuid().optional() }).strict()
    .refine(input => !input.order || !!input.shop),
]);

export const GET = withAuth(async (actor, request: Request, { params }: Params) => {
  const { id } = await params;
  const parsed = query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsed.success) return apiError(422, "filters", "Confira a loja escolhida.");
  const desk = "view" in parsed.data ? await foodOrderList(actor, id)
    : await foodDesk(actor, id, parsed.data.shop, parsed.data.order);
  return desk ? Response.json(desk, { headers }) : missing();
});

export const POST = withAuth(async (actor, request: Request, { params }: Params) => {
  if (!mismoOrigen(request) || request.headers.get("sec-fetch-site") === "cross-site")
    return apiError(403, "origin", "Origem inválida.");
  if (!checkRateLimit("food-draft:" + actor.organizationId + ":" + actor.userId, { windowMs: 60_000, max: 60 }).allowed)
    return apiError(429, "rate_limit", "Aguarde um momento para preparar outra resposta.");
  const { id } = await params;
  const input = await parseBody(request, foodDraftSchema);
  if (!input.ok) return input.response;
  try {
    const result = await prepareFoodDraft(actor, id, input.data);
    return result ? Response.json(result, { headers }) : missing();
  } catch (error) {
    if (error instanceof FoodError) return apiError(409, "unavailable", error.message);
    throw error;
  }
});
