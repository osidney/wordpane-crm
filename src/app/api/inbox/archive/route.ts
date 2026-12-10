import { connectionAllowed } from "@/server/channels/connection-access";
import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { getDb,schema } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { closeForFeedback } from "@/server/feedback/service";
import { isEmailPlatform } from "@/lib/zernio-inbox";
import { publish } from "@/server/events/bus";
import { accountAccess,extraInboxEnabled,sameOriginWrite,verifyThread } from "@/server/zernio/inbox-extra";
import { restoreEmail } from "@/server/zernio/archive";

const ref=z.string().min(1).max(2048);
const command=z.union([
  z.object({archived:z.boolean(),conversationId:ref,requestFeedback:z.boolean().optional()}),
  z.object({archived:z.boolean(),accountId:ref,thread:z.object({id:ref,proof:z.string().length(64),name:z.string().max(2048),
    subject:z.string().max(4096).optional(),preview:z.string().max(10000),receivedAt:z.iso.datetime({offset:true}),time:z.iso.datetime({offset:true}).optional()})}),
]);
export const POST=withAuth(async(session,req:Request)=>{
  if(!sameOriginWrite(req)) return apiError(403,"origin","Origem inválida.");
  const body=await parseBody(req,command);
  if(!body.ok)return body.response;
  const org=session.organizationId,input=body.data;
  if("conversationId" in input){
    if (!canUseModule(session,"inbox",true)) return apiError(403,"scope","Sem permissão para encerrar o atendimento.");
    const result=await closeForFeedback(session,input.conversationId,input.archived,input.requestFeedback === true);
    if(!result)return apiError(404,"missing","Conversa não encontrada.");
    publish(org,{type:"conversation.updated",data:{conversation:{id:result.id}}});
    return Response.json({archived:input.archived,feedback:result.feedback});
  } else {
    const {proof,...snapshot}=input.thread;
    if(!(await extraInboxEnabled(org)) || !verifyThread(org,input.accountId,snapshot.id,proof))return apiError(403,"scope","Conversa indisponível.");
    const account=await connectionAllowed(session,"zernio:"+input.accountId) && await accountAccess(org,input.accountId);
    if(!account || !isEmailPlatform(account.platform))return apiError(404,"mailbox","Caixa indisponível.");
    if(input.archived){
      const receivedAt=new Date(snapshot.receivedAt);
      if(receivedAt<account.connectedAt)return apiError(422,"date","Atualize a conversa antes de fechar.");
      await getDb().insert(schema.archivedEmail).values({organizationId:org,mailbox:account.mailbox,threadId:snapshot.id,receivedAt,snapshot})
        .onConflictDoUpdate({target:[schema.archivedEmail.mailbox,schema.archivedEmail.threadId],set:{receivedAt,snapshot}});
    }else await restoreEmail(org,account.mailbox,snapshot.id);
  }
  return Response.json({archived:input.archived});
});
