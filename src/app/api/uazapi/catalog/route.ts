import { z } from "zod";
import { apiError,parseBody,withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { uazKey } from "@/lib/uaz-account";
import { canReadConversation } from "@/server/access/scope";
import { allowedConnections,connectionAllowed } from "@/server/channels/connection-access";
import { getConversation } from "@/server/inbox/queries";
import { mismoOrigen } from "@/server/oauth/puerta";
import { proposalsEnabled } from "@/server/proposals/access";
import { httpsImage,publishCatalogProduct,readUazCatalog } from "@/server/uazapi/catalog";
import { UazapiError } from "@/server/uazapi/client";
import { verticalActive } from "@/server/verticals/access";
import { listUazAccounts,uazCredentials } from "@/server/uazapi/settings";

const accountKey = z.string().regex(/^[\w-]{1,80}$/);
const canManage = (actor:SessionContext) => actor.role === "owner" && canUseModule(actor,"settings",true);

async function resolveAccess(actor:SessionContext,account:string) {
  if (!accountKey.safeParse(account).success || !await connectionAllowed(actor,"whatsapp:"+account))
    throw new UazapiError(404,"Conexão não encontrada.");
  const access = await uazCredentials(actor.organizationId,account);
  if (!access) throw new UazapiError(404,"Conexão Uazapi não encontrada.");
  return access;
}

async function result(operation:()=>Promise<unknown>) {
  try {
    return Response.json(await operation(),{headers:{"Cache-Control":"private, no-store"}});
  } catch (error) {
    if (error instanceof UazapiError) return apiError(error.status,"uazapi_catalog",error.message);
    return apiError(500,"uazapi_catalog","Não foi possível consultar o catálogo Uazapi.");
  }
}

export const GET = withAuth(async (actor,request:Request) => result(async () => {
  const query = new URL(request.url).searchParams;
  const conversation = query.get("conversation");
  let account = query.get("account");
  if (conversation) {
    if (conversation.length>160 || !canUseModule(actor,"inbox") || !await canReadConversation(actor,conversation))
      throw new UazapiError(404,"Conversa não encontrada.");
    const row = await getConversation(actor.organizationId,conversation);
    if (!row || row.conversation.isTest || row.conversation.channel !== "whatsapp" || row.contact.archivedAt)
      throw new UazapiError(404,"Conversa indisponível para catálogo.");
    account = uazKey(row.contact.waIdentity);
  } else if (!canManage(actor) && !canUseModule(actor,"campaigns",true)) {
    throw new UazapiError(403,"Seu perfil não permite consultar esta conexão.");
  }
  if (!account) {
    const accounts = await allowedConnections(actor,await listUazAccounts(actor.organizationId),a=>"whatsapp:"+a.key);
    return {accounts};
  }
  const cursor = query.get("after") ?? undefined;
  if (cursor && cursor.length>4096) throw new UazapiError(422,"Página inválida.");
  const catalog = await readUazCatalog(await resolveAccess(actor,account),cursor);
  return { ...catalog,products:canManage(actor) ? catalog.products : catalog.products.filter(p=>!p.hidden&&!p.restricted) };
}));

export const POST = withAuth(async (actor,request:Request) => {
  if (!canManage(actor) || !mismoOrigen(request))
    return apiError(403,"forbidden","A publicação exige acesso administrativo.");
  const input = await parseBody(request,z.object({account:accountKey,productId:z.uuid(),imageUrl:httpsImage,source:z.enum(["proposals","food"]).default("proposals")}));
  if (!input.ok) return input.response;
  const sourceAvailable = input.data.source === "food"
    ? canUseModule(actor,"food",true) && await verticalActive(actor.organizationId,"food")
    : canUseModule(actor,"proposals",true) && await proposalsEnabled(actor.organizationId);
  if (!sourceAvailable) return apiError(403,"forbidden","O catálogo de origem precisa estar ativo.");
  return result(async () => publishCatalogProduct(actor.organizationId,await resolveAccess(actor,input.data.account),input.data));
});
