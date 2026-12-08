import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canConfigure } from "@/lib/auth/roles";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { getConversation } from "@/server/inbox/queries";
import { mismoOrigen } from "@/server/oauth/puerta";
import { contactShopConnections, contactShopOrders, linkShopOrder, listLinkableShops, shopOrdersEnabled } from "@/server/shop-orders/service";

type Params = { params: Promise<{id:string}> };

const listing = z.object({
  query: z.string().trim().max(160).default(""),
  kind: z.enum(["all", "store", "digital"]).default("all"),
  connection: z.uuid().optional(),
  page: z.coerce.number().int().min(1).max(100000).default(1),
});

export const GET = withAuth(async (actor,request:Request,{params}:Params)=>{
  const {id}=await params;
  if (!await shopOrdersEnabled(actor.organizationId)) return apiError(404,"not_found","Módulo desativado.");
  const conversation=await getConversation(actor.organizationId,id);
  if (!conversation || conversation.conversation.isTest || conversation.contact.archivedAt) return apiError(404,"not_found","Conversa não encontrada.");
  const allowLink = canConfigure(actor.role) && !needsConversationFilter(actor) && canUseModule(actor,"inbox",true);
  const filters = listing.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!filters.success) return apiError(422,"invalid_filters","Confira os filtros dos pedidos.");
  const [result, connections, shops] = await Promise.all([
    contactShopOrders(actor.organizationId,conversation.contact.id,filters.data),
    contactShopConnections(actor.organizationId,conversation.contact.id),
    allowLink ? listLinkableShops(actor.organizationId) : [],
  ]);
  return Response.json({ ...result, connections, shops }, { headers: { "Cache-Control": "private, no-store" } });
});

export const POST = withAuth(async (actor,request:Request,{params}:Params)=>{
  const {id}=await params;
  if (!mismoOrigen(request) || !canConfigure(actor.role) || needsConversationFilter(actor) || !canUseModule(actor,"inbox",true))
    return apiError(403,"forbidden","Apenas administradores podem vincular pedidos.");
  if (!await shopOrdersEnabled(actor.organizationId)) return apiError(404,"not_found","Módulo desativado.");
  const conversation=await getConversation(actor.organizationId,id);
  if (!conversation || conversation.conversation.isTest || conversation.contact.archivedAt) return apiError(404,"not_found","Conversa não encontrada.");
  const body=await parseBody(request,z.object({shop:z.uuid(),number:z.string().trim().min(1).max(160)}));
  if (!body.ok) return body.response;
  if (!await linkShopOrder(actor.organizationId,conversation.contact.id,body.data.shop,body.data.number))
    return apiError(404,"not_found","Pedido indisponível para vínculo. Confira a loja e o número.");
  return Response.json({ok:true});
});
