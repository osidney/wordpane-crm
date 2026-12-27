import {z} from "zod";
import {apiError,parseBody,withAuth} from "@/lib/api";
import {mismoOrigen} from "@/server/oauth/puerta";
import {checkRateLimit} from "@/lib/rate-limit";
import {chatJson} from "@/lib/ai";
import {canUseModule} from "@/lib/auth/crm-access";
import {localBrief} from "@/lib/activity";

const count=z.number().int().min(0).max(100000);
const input=z.strictObject({atendimentos:count,foraDoPrazo:count,alertas:count,mencoes:count,retornos:count,outros:count})
  .refine(c=>c.foraDoPrazo<=c.atendimentos);
export const POST=withAuth(async (session,req:Request)=>{
  if(!mismoOrigen(req))return apiError(403,"origin","Origem não autorizada.");
  const parsed=await parseBody(req,input);
  if(!parsed.ok)return parsed.response;
  const org=session.organizationId;
  const headers={"Cache-Control":"private, no-store"};
  const fallback=()=>Response.json({ai:false,summary:localBrief(parsed.data)},{headers});
  if(process.env.WORDPANE_LOCAL_SIMULATOR==="1" || !canUseModule(session,"agent",true) ||
    !checkRateLimit("notification-brief:"+org+":"+session.userId,{windowMs:60000,max:2}).allowed ||
    !checkRateLimit("notification-brief:"+org,{windowMs:3600000,max:30}).allowed)return fallback();
  try{
    const answer=await chatJson(z.object({summary:z.string().trim().min(1).max(550)}),[
      {role:"system",content:"Responda em JSON {summary:string}, português do Brasil. Sugira em até três frases uma ordem de trabalho para os avisos ativos de hoje. Priorize alertas e prazos vencidos. Fora do prazo é subconjunto de atendimentos. Ignore categorias zeradas. Não invente dados nem afirme ter tomado ações."},
      {role:"user",content:JSON.stringify(parsed.data)}
    ],{organizationId:org,usageContext:{kind:"intelligence_query"},timeoutMs:12000});
    if(answer.ok)return Response.json({ai:true,summary:answer.data.summary},{headers});
  }catch{/* Do not expose provider details */}
  return fallback();
});
