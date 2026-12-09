import { apiError, parseBody, withAuth } from "@/lib/api";
import { mismoOrigen } from "@/server/oauth/puerta";
import { FollowupError, followupCommand, followupDetails } from "@/server/followup/service";
import { followupInput } from "@/lib/followup";

export const GET=withAuth(async (s,req:Request) => {
  const id=new URL(req.url).searchParams.get("conversa");
  if (!id || id.length>160) return apiError(422,"conversation","Selecione uma conversa.");
  try { return Response.json(await followupDetails(s,{conversation:id}),{headers:{"Cache-Control":"no-store"}}); }
  catch (error) {
    if (error instanceof FollowupError) return apiError(error.status,"followup",error.message);
    throw error;
  }
});
export const POST=withAuth(async (s,req:Request) => {
  if (!mismoOrigen(req)) return apiError(403,"origin","Origem não autorizada.");
  const body=await parseBody(req,followupInput);
  if (!body.ok) return body.response;
  try { await followupCommand(s,body.data); return Response.json({ok:true}); }
  catch (error) {
    if (error instanceof FollowupError) return apiError(error.status,"followup",error.message);
    throw error;
  }
});
