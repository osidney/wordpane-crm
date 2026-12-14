import { getOrCreateConversation } from "@/server/inbox/ingest";
import { enabledChannelsForOrg } from "@/server/channels/enabled";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { canUseModule } from "@/lib/auth/crm-access";
import { contactPhone } from "@/lib/contact-profile";
import { getDb, schema } from "@/lib/db";
import { normalizeMx } from "@/lib/meta/client";
import { PRIMARY_UAZ } from "@/lib/uaz-account";
import { canReadContact, canReadConversation } from "@/server/access/scope";
import { connectionAllowed } from "@/server/channels/connection-access";
import { lockMatchingNumber } from "@/server/contact-profile";
import { uazCredentials } from "@/server/uazapi/settings";
import { uazRequest } from "@/server/uazapi/client";
import { getCredentialsByOrg } from "@/server/whatsapp/credentials";
import { mismoOrigen } from "@/server/oauth/puerta";

const lookup = z.object({phone:contactPhone.pipe(z.string().min(7)), key:z.string().min(1).max(80), openContactId:z.string().min(1).max(100).optional()});
export const POST = withAuth(async (session, req: Request) => {
  if (!mismoOrigen(req) || !canUseModule(session,"inbox",true) || !canUseModule(session,"contacts"))
    return apiError(403,"permission","Sem acesso a contatos e conversas.");
  const input=await parseBody(req,lookup);
  if (!input.ok) return input.response;
  const {key}=input.data;
  const phone=normalizeMx(input.data.phone);
  const org=session.organizationId;
  if (!(await enabledChannelsForOrg(org)).has("whatsapp") || !await connectionAllowed(session,"whatsapp:"+key)) return apiError(403,"connection","Conexão indisponível.");
  const access=await uazCredentials(org,key);
  if (access ? !access.connected : key!==PRIMARY_UAZ || (await getCredentialsByOrg(org))?.status!=="connected")
    return apiError(409,"offline","Reconecte o WhatsApp e tente novamente.");
  const db=getDb();
  const found=await db.transaction(tx=>lockMatchingNumber(tx,org,key,phone));
  const {openContactId}=input.data;
  if(openContactId && found?.id!==openContactId)
    return apiError(409,"contact_changed","O cadastro mudou. Consulte o número novamente.");
  if(found){
    const unavailable=()=>apiError(409,"unavailable","Este contato não está disponível para atendimento.");
    if(!await canReadContact(session,found.id)) return unavailable();
    const c=schema.contact, v=schema.conversation;
    const [row]=await db.select({archived:c.archivedAt,conversationId:v.id}).from(c)
      .leftJoin(v,and(eq(v.contactId,c.id),eq(v.organizationId,org),eq(v.isTest,false)))
      .where(and(eq(c.id,found.id),eq(c.organizationId,org))).limit(1);
    if(!row || row.archived || (row.conversationId && !await canReadConversation(session,row.conversationId))) return unavailable();
    if(openContactId && !row.conversationId){
      const conversation=await getOrCreateConversation(org,found.id);
      if(!await canReadConversation(session,conversation.id)) return unavailable();
      return Response.json({id:found.id,name:found.name,conversationId:conversation.id});
    }
    return Response.json({id:found.id,name:found.name,conversationId:row.conversationId});
  }
  if(!canUseModule(session,"contacts",true)) return apiError(403,"permission","Sem permissão para criar contatos.");
  let name="";
  if(access){
    const result=await uazRequest(access,"/chat/details",{number:phone,preview:true},1024*1024,4500).catch(()=>null);
    const profile=z.object({wa_name:z.string().nullish(),business_name:z.string().nullish(),name:z.string().nullish()}).safeParse(result);
    if(profile.success) name=(profile.data.wa_name?.trim() || profile.data.business_name?.trim() || profile.data.name?.trim() || "").slice(0,120);
  }
  return Response.json({name});
});
