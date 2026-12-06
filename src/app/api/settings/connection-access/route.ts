import { z } from "zod";
import { apiError, parseBody, withAuth } from "@/lib/api";
import { hasPermission } from "@/lib/auth/crm-access";
import { connectionAccessSettings, saveConnectionAccess } from "@/server/channels/connection-access";
import { publish } from "@/server/events/bus";
import { mismoOrigen } from "@/server/oauth/puerta";

export const GET = withAuth(async session => {
  if (!hasPermission(session,"managePermissions")) return apiError(403,"permission","Você não pode gerenciar o acesso às conexões.");
  return Response.json(await connectionAccessSettings(session.organizationId),{headers:{"Cache-Control":"private, no-store"}});
});
const update = z.object({
  key:z.string().min(1).max(250),
  restricted:z.boolean(),
  memberIds:z.array(z.string().min(1).max(180)).max(250),
});
export const PUT = withAuth(async (session,request:Request)=>{
  if (!mismoOrigen(request) || !hasPermission(session,"managePermissions"))
    return apiError(403,"permission","Você não pode gerenciar o acesso às conexões.");
  const result=await parseBody(request,update);
  if (!result.ok) return result.response;
  if (!await saveConnectionAccess(session.organizationId,result.data))
    return apiError(422,"account","Confira a conexão e os membros selecionados.");
  publish(session.organizationId,{type:"assignment.changed",data:{email:false}});
  return Response.json({ok:true});
});
