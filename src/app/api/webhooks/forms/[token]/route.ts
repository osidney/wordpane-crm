import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { apiError } from "@/lib/api";
import { getDb,schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { checkRateLimit,clientIp } from "@/lib/rate-limit";
import { createLeadForContact } from "@/server/inbox/lead-activity";
import { readSubmission, FormError } from "@/server/forms/payload";
import { publish } from "@/server/events/bus";

const hash=(s:string)=>createHash("sha256").update(s).digest("hex");
const missing=()=>apiError(404,"not_found","Webhook não encontrado.");
export async function POST(req:Request,{params}:{params:Promise<{token:string}>}) {
  const {token}=await params;
  if(!/^[0-9a-f]{64}$/.test(token)) return missing();
  if(!checkRateLimit("forms-ip:"+clientIp(req.headers),{windowMs:60000,max:240}).allowed)
    return apiError(429,"rate_limit","Aguarde um minuto antes de reenviar.");
  const db=getDb(),{formHook,formReceipt,lead,contact,leadActivity}=schema;
  const [hook]=await db.select().from(formHook).where(eq(formHook.tokenHash,hash(token)));
  if(!hook)return missing();
  try {
    const data=await readSubmission(req,hook.mapping);
    const result=await db.transaction(async tx=>{
      const org=hook.organizationId;
      const [current]=await tx.select().from(formHook).where(scoped(formHook.organizationId,org,eq(formHook.id,hook.id))).for("update");
      if(!current)throw new FormError(404,"Webhook desativado.");
      if(!current.ownerId)throw new FormError(409,"Configure um webhook com responsável ativo.");
      const fingerprint=hash(data.submission?"id:"+data.submission:"body:"+JSON.stringify({...data,origin:undefined}));
      const match=scoped(formReceipt.organizationId,org,eq(formReceipt.hookId,hook.id),eq(formReceipt.fingerprint,fingerprint));
      const [receipt]=await tx.select().from(formReceipt).where(match);
      const now=new Date();
      if(receipt && (data.submission || now.getTime()-receipt.createdAt.getTime()<600000))return false;
      const contactId=newId("contact");
      const ficha: Record<string,string>={"Formulário":current.name};
      if(data.origin.utm_campaign)ficha["Campanha"]=data.origin.utm_campaign;
      if(data.email) ficha["E-mail"]=data.email;
      if(data.page) ficha["Página de origem"]=data.page;
      if(data.service) ficha["Serviço de interesse"]=data.service;
      await tx.insert(contact).values({id:contactId,organizationId:org,waIdentity:"form:"+contactId,
        phone:data.phone||null,name:data.name,nameSource:"manual",source:"otro",ficha});
      const offer=await createLeadForContact({organizationId:org,contactId,at:now,stageId:current.entryStage??undefined},tx);
      if(!offer)throw new FormError(409,"O pipeline precisa de uma etapa aberta.");
      const due=new Date(now.getTime()+current.minutes*60000);
      const title=data.service?"Primeiro contato · "+data.service.slice(0,180):"Primeiro contato";
      await tx.update(lead).set({adOrigin:data.origin,nextAction:title,nextDue:due,nextOwner:current.ownerId,nextVersion:1})
        .where(scoped(lead.organizationId,org,eq(lead.id,offer.id)));
      await tx.insert(leadActivity).values([{id:crypto.randomUUID(),leadId:offer.id,kind:"note",
        body:["Recebido por webhook · "+current.name,...Object.entries(ficha).filter(([k])=>k!=="Formulário").map(([k,v])=>k+" · "+v),data.message].filter(Boolean).join("\n")},
        {id:crypto.randomUUID(),leadId:offer.id,kind:"scheduled",body:title,due}]);
      if(receipt)await tx.update(formReceipt).set({createdAt:now}).where(match);
      else await tx.insert(formReceipt).values({organizationId:org,hookId:hook.id,fingerprint,createdAt:now});
      return true;
    });
    if(result)publish(hook.organizationId,{type:"lead.created",data:{}});
    return Response.json({received:true,duplicate:!result},{status:result?201:200});
  }catch(error){
    if(error instanceof FormError)return apiError(error.status,"form",error.message);
    if(error instanceof SyntaxError || error instanceof TypeError)return apiError(422,"invalid","Não foi possível ler o formulário.");
    return apiError(500,"internal","Não foi possível registrar a oportunidade.");
  }
}
