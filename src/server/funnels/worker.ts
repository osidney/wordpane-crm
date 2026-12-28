import { getSql } from "@/lib/db";
import { deliver,type Delivery } from "./providers";
async function processOne(){
 const sql=getSql();
 const [job]=await sql`UPDATE funnel_conversion SET state='sending',attempts=attempts+1,available=now()+interval '5 minutes'
    WHERE id=(SELECT id FROM funnel_conversion WHERE state IN ('pending','sending') AND available<=now()
    ORDER BY available FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id,attempts,organization_id`;
 if(!job)return false;
 const [item]=await sql<Delivery[]>`SELECT q.id,q.provider,q.event,to_char(q.occurred,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at,
    q.amount_cents,q.currency,l.ad_origin,f.google_enabled,f.meta_enabled,f.customer_id,f.purchase_action,f.qualification_action,
    f.dataset_id,f.waba_id,f.google_secret,f.meta_secret,(SELECT a.ctwa_clid FROM ad_attribution a JOIN conversation c ON c.id=a.conversation_id AND c.organization_id=a.organization_id AND c.contact_id=l.contact_id
      WHERE l.is_primary AND a.organization_id=q.organization_id AND a.contact_id=l.contact_id AND NOT c.is_test AND a.ctwa_clid IS NOT NULL ORDER BY a.created_at LIMIT 1) AS ctwa
    FROM funnel_conversion q JOIN lead l ON l.id=q.lead_id AND l.organization_id=q.organization_id JOIN sales_funnel f ON f.organization_id=q.organization_id AND f.id=q.funnel_id
    WHERE q.id=${job.id} AND q.organization_id=${job.organization_id}`;
 if(!item)return true;
 let state:string,detail:string;
 try{({state,detail}=await deliver(item));}
 catch(e){state=job.attempts>=4?"failed":"pending";detail=e instanceof Error?e.message:"Falha na entrega.";}
 await sql`UPDATE funnel_conversion SET state=${state},detail=${detail},available=now()+interval '1 minute' * attempts
    WHERE id=${job.id} AND attempts=${job.attempts} AND organization_id=${job.organization_id}`;
 return true;
}
export function startFunnelConversions(){
 if(process.env.NEXT_PHASE==="phase-production-build")return;
 let busy=false;
 const tick=async()=>{if(busy)return;busy=true;try{for(let i=0;i<20 && await processOne();i++){/* drain available jobs */}}catch{console.warn("[ads] Falha ao consultar fila de conversões.");}finally{busy=false;}};
 setInterval(()=>void tick(),15000).unref();void tick();
}
