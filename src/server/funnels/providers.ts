import { createSign } from "node:crypto";
import { graphRequest } from "@/lib/meta/client";
import { decryptSecret,type EncryptedValue } from "@/lib/crypto";
export type Delivery = {
 id:string; provider:string; event:string; at:string; amount_cents:number|null; currency:string|null;
 google_enabled:boolean; meta_enabled:boolean; customer_id:string; purchase_action:string; qualification_action:string;
 dataset_id:string; waba_id:string; ctwa:string|null; ad_origin:Record<string,string>|null;
 google_secret:EncryptedValue|null;meta_secret:EncryptedValue|null;
};
export async function deliver(d:Delivery):Promise<{state:"sent"|"skipped";detail:string}>{
 const origin=d.ad_origin??{},purchase=d.event==="purchase";
 const price=purchase && d.amount_cents!==null && d.currency?{value:d.amount_cents/100,currency:d.currency}:null;
 if(d.provider==="google"){
  if(!d.google_enabled)return {state:"skipped",detail:"Conector desativado."};
  const adIdentifiers=Object.fromEntries(["gclid","gbraid","wbraid"].filter(k=>origin[k]).map(k=>[k,origin[k]]));
  if(!Object.keys(adIdentifiers).length)return {state:"skipped",detail:"Identificador do clique Google ausente."};
  if(!d.google_secret)throw new Error("Conta de serviço ausente.");
  const key=JSON.parse(decryptSecret(d.google_secret));
  const now=Math.floor(Date.now()/1000),aud="https://oauth2.googleapis.com/token";
  const b64=(o:unknown)=>Buffer.from(JSON.stringify(o)).toString("base64url");
  const assertion=b64({alg:"RS256",typ:"JWT"})+"."+b64({iss:key.client_email,scope:"https://www.googleapis.com/auth/datamanager",aud,iat:now,exp:now+3600});
  const signature=createSign("RSA-SHA256").update(assertion).sign(key.private_key,"base64url");
  const access=await fetch(aud,{method:"POST",signal:AbortSignal.timeout(12000),body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:assertion+"."+signature})});
  if(!access.ok)throw new Error("Autenticação Google recusada ("+access.status+").");
  const token=await access.json();
  const response=await fetch("https://datamanager.googleapis.com/v1/events:ingest",{method:"POST",signal:AbortSignal.timeout(15000),
    headers:{Authorization:"Bearer "+token.access_token,"Content-Type":"application/json"},
    body:JSON.stringify({destinations:[{operatingAccount:{accountType:"GOOGLE_ADS",accountId:d.customer_id},productDestinationId:purchase?d.purchase_action:d.qualification_action}],
      events:[{eventTimestamp:d.at,transactionId:d.id,adIdentifiers,...(price?{conversionValue:price.value,currency:price.currency}:{})}]})});
  if(!response.ok)throw new Error("Google Ads recusou o envio ("+response.status+").");
  const ack=await response.json();if(!ack.requestId)throw new Error("Google não confirmou o recebimento.");
  return {state:"sent",detail:"Protocolo "+ack.requestId};
 }
 if(!d.meta_enabled)return {state:"skipped",detail:"Conector desativado."};
 if(!origin.fbc && !(d.ctwa && d.waba_id))return {state:"skipped",detail:"Clique Meta ou identificação da conta WhatsApp indisponível."};
 if(!d.meta_secret)throw new Error("Token da Meta ausente.");
 const event={event_id:d.id,event_name:purchase?"Purchase":"QualifiedLead",event_time:Math.floor(Date.parse(d.at)/1000),
   ...(price?{custom_data:price}:{}),...(origin.fbc?{action_source:"system_generated",user_data:{fbc:origin.fbc}}:
     {action_source:"business_messaging",messaging_channel:"whatsapp",user_data:{ctwa_clid:d.ctwa,whatsapp_business_account_id:d.waba_id}})};
 let ack;
 try{ack=await graphRequest<{events_received:number;fbtrace_id?:string}>(d.dataset_id+"/events",{method:"POST",token:decryptSecret(d.meta_secret),body:{data:[event]}});}
 catch{throw new Error("Envio à Meta falhou. Confira credenciais, conjunto de dados e permissões.");}
 if(!ack.events_received)throw new Error("Meta recebeu zero eventos.");
 return {state:"sent",detail:ack.fbtrace_id?"Protocolo "+ack.fbtrace_id:"Recebimento confirmado."};
}
