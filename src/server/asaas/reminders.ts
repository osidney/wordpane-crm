import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb,schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { addDaysISO, dayIsoInTz, timeInTz } from "@/lib/time/slots";
import { sendText } from "@/server/inbox/send";
import { asaasEnabled, connection, credentials } from "./access";
import { matchesOffer, target } from "./charges";
import { requestAsaas,paymentSchema,invoiceUrl } from "./client";
import { paymentButtonLabel,paymentSummary } from "./types";

import { runRecurringPhase } from "./recurring-reminders";

const {reminderLog:log,reminderRule:rule,asaasCharge:charge}=schema;
const timezone="America/Sao_Paulo";
export async function runBillingReminders(now=new Date()){
  const db=getDb(), today=dayIsoInTz(now,timezone);
  const hour=Number(timeInTz(now.toISOString(),timezone).slice(0,2));
  const rules=await db.select().from(rule);
  for(const {organizationId:org,settings} of rules){
    if(hour!==settings.hour || (!settings.before.enabled && !settings.after.enabled)) continue;
    if((await connection(org))?.environment!=="production")continue;
    for(const phase of ["before","after"] as const){
      const step=settings[phase];
      if(!step.enabled)continue;
      const due=addDaysISO(today,phase==="before"?step.days:-step.days);
      if (settings.recurringEnabled) {
        try { await runRecurringPhase(org,settings,phase,due); }
        catch { console.warn("[asaas] Falha ao consultar faturas recorrentes para lembrete."); }
      }
      if (settings.oneOffEnabled === false) continue;
      const rows=await db.select({c:charge}).from(charge).leftJoin(log,and(eq(log.chargeId,charge.id),eq(log.phase,phase)))
        .where(scoped(charge.organizationId,org,eq(charge.environment,"production"),eq(charge.delivery,"sent"),eq(charge.dueDate,due),
          inArray(charge.paymentStatus,["PENDING","OVERDUE"]),isNull(log.chargeId)));
      for(const {c} of rows){
        if(!c.providerId || !c.invoiceUrl)continue;
        try {
          const recipient=await target(org,c.leadId);
          if(recipient?.conversationId!==c.conversationId || !["uazapi","meta"].includes(recipient.channelState))continue;
          const payment=await requestAsaas(await credentials(org,"production"),"/payments/"+encodeURIComponent(c.providerId),paymentSchema);
          if(payment.deleted || !["PENDING","OVERDUE"].includes(payment.status) || payment.id!==c.providerId ||
             !matchesOffer(c,payment) || invoiceUrl(payment.invoiceUrl)!==c.invoiceUrl)continue;
          const [current]=await db.select().from(rule).where(scoped(rule.organizationId,org));
          if (current?.settings.oneOffEnabled === false || !current?.settings[phase].enabled || current.settings[phase].days!==step.days || current.settings.hour!==hour)continue;
          const [claim]=await db.insert(log).values({chargeId:c.id,phase,status:"Sem confirmação"}).onConflictDoNothing().returning();
          if(!claim)continue;
          const text=current.settings[phase].text+"\n\n"+paymentSummary(c);
          await sendText({organizationId:org,conversationId:c.conversationId,text:text+"\n"+c.invoiceUrl,
            uazapiButtons:{type:"buttons",text,buttons:[{type:"URL",text:paymentButtonLabel,id:c.invoiceUrl}]}});
          await db.update(log).set({status:"Enviado"}).where(and(eq(log.chargeId,c.id),eq(log.phase,phase)));
        }catch{console.warn("[asaas] Não foi possível concluir a verificação ou o envio do lembrete.");}
      }
    }
  }
}
let busy=false;
export function startBillingReminders(){
  if(!asaasEnabled()||process.env.NEXT_PHASE==="phase-production-build")return;
  const tick=async()=>{if(busy)return;busy=true;try{await runBillingReminders();}catch{console.warn("[asaas] Falha ao consultar lembretes.");}finally{busy=false;}};
  setInterval(()=>void tick(),60000).unref();void tick();
}
