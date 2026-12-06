import { z } from "zod";
import { getSql } from "@/lib/db";
import type { ISql } from "postgres";
import { type EncryptedValue } from "@/lib/crypto";
import { dayIsoInTz } from "@/lib/time/slots";
import { FoodError } from "@/lib/food";
import { asaasEnabled, credentials } from "@/server/asaas/access";
import { ensureCustomer } from "@/server/asaas/charges";
import { invoiceUrl, paymentSchema, ProviderError, requestAsaas, type Access, type Payment } from "@/server/asaas/client";
import { appendFoodEvent } from "./service";

type PixRow={id:string;org:string;pix:Access["environment"];payer:string|null;total:number;attempted:boolean;provider:string|null;state:string;payState:string;timezone:string;created:string};
const pixSelect=(sql:ISql)=>sql`o.id,o.organization_id as org,o.pix_environment as pix,o.pix_payer::text as payer,o.total,
  o.was_pix_requested as attempted,o.provider_payment as provider,o.state,o.payment_state as "payState",
  s.timezone,o.created_at::text as created`;
const reference=(id:string)=>"food:"+id;
function matches(row:PixRow,payment:Payment){
  return payment.externalReference===reference(row.id)&&Math.round(payment.value*100)===row.total&&payment.billingType==="PIX";
}

async function saveAuthoritative(sql:ISql,row:PixRow,payment:Payment){
  if(!matches(row,payment)||row.provider&&row.provider!==payment.id) return false;
  const paid=["RECEIVED","CONFIRMED","RECEIVED_IN_CASH"].includes(payment.status);
  const late=Date.now()-new Date(row.created).getTime()>20*60000;
  const state=paid&&row.state==="awaiting"&&!late?"new":row.state;
  const payState=paid
    ? (row.state==="cancelled"||row.state==="awaiting"&&late?"review":"paid")
    : payment.status==="REFUNDED"?"refunded"
    : payment.status==="REFUND_REQUESTED"||payment.status==="CHARGEBACK_REQUESTED"?"review"
    : payment.deleted||payment.status==="OVERDUE"?"failed"
    : ["paid","refunded","review"].includes(row.payState)?row.payState:"pending";
  const next=paid&&row.state==="awaiting"&&late?"cancelled":payState==="refunded"&&["awaiting","new"].includes(row.state)?"cancelled":state;
  await sql`update food_order set provider_payment=${payment.id},state=${next},payment_state=${payState},payment_url=${invoiceUrl(payment.invoiceUrl)},
    pix_payer=null,updated_at=now() where organization_id=${row.org} and id=${row.id}`;
  if(next!==row.state) await appendFoodEvent(sql,row.org,row.id,next,"asaas");
  return true;
}

async function orderAccess(slug:string,id:string){
  const sql=getSql();
  const [row]=await sql<PixRow[]>`select ${pixSelect(sql)} from food_order o
    join food_shop s on s.id=o.shop_id and s.organization_id=o.organization_id
    join settings_module m on m.organization_id=s.organization_id and m.module='food'
    where s.slug=${slug} and s.published and o.id=${id} and o.pay_method='pix'`;
  if(!row||!asaasEnabled()) throw new FoodError("Pix indisponível.");
  return row;
}

const listPayments=z.object({data:z.array(paymentSchema)});
async function findReference(access:Access,id:string){
  const list=await requestAsaas(access,"/payments?limit=2&externalReference="+encodeURIComponent(reference(id)),listPayments);
  const exact=list.data.filter(item=>item.externalReference===reference(id));
  if(exact.length>1) throw new FoodError("Pagamento em conferência pela loja.");
  return exact[0]??null;
}

export async function issueFoodPix(slug:string,id:string) {
  const row=await orderAccess(slug,id);
  if(row.state!=="awaiting") throw new FoodError("Este pedido não está aguardando pagamento.");
  if(Date.now()-new Date(row.created).getTime()>20*60000) throw new FoodError("O prazo de pagamento terminou. Fale com a loja.");
  const sql=getSql(),access=await credentials(row.org,row.pix);
  const provider=row.provider
    ? await requestAsaas(access,"/payments/"+encodeURIComponent(row.provider),paymentSchema)
    : await findReference(access,row.id);
  let payment=provider;
  if(!payment){
    if(row.attempted||!row.payer) throw new FoodError("Aguardando confirmação do Pix. Consulte o mesmo pedido em instantes.");
    const customer=await ensureCustomer({organizationId:row.org,customerId:null,payer:JSON.parse(row.payer) as EncryptedValue},access);
    const claimed=await sql`update food_order set was_pix_requested=true where id=${row.id} and organization_id=${row.org}
      and state='awaiting' and provider_payment is null and not was_pix_requested returning id`;
    if(!claimed.length) throw new FoodError("A cobrança está sendo processada. Consulte o mesmo pedido.");
    try {
      payment=await requestAsaas(access,"/payments",paymentSchema,{
        billingType:"PIX",customer,value:row.total/100,dueDate:dayIsoInTz(new Date(),row.timezone),
        description:"Pedido no cardápio",externalReference:reference(row.id),
      });
    } catch(error) {
      if(error instanceof ProviderError&&error.rejected) await sql`update food_order set was_pix_requested=false where id=${row.id} and provider_payment is null`;
      throw error;
    }
  }
  const matched=await saveFoodPix(row.org,row.pix,payment.id,reference(row.id),access,payment);
  if(!matched) throw new FoodError("Pagamento em conferência pela loja.");
  if(payment.status!=="PENDING") return {payload:null,qr:null};
  const qr=await requestAsaas(access,"/payments/"+encodeURIComponent(payment.id)+"/pixQrCode",
    z.object({encodedImage:z.string().max(250000).regex(/^[A-Za-z0-9+/=]+$/),payload:z.string().min(1).max(2000)}));
  return {payload:qr.payload,qr:qr.encodedImage};
}

export async function saveFoodPix(org:string,env:Access["environment"],provider:string,external:string|null|undefined,access:Access,known?:Payment){
  if(!external?.match(/^food:[0-9a-f-]{36}$/i)) return false;
  const id=z.uuid().safeParse(external.slice(5));
  if(!id.success) return false;
  return getSql().begin(async tx=>{
    const [row]=await tx<PixRow[]>`select ${pixSelect(tx)} from food_order o join food_shop s on s.id=o.shop_id and s.organization_id=o.organization_id
      where o.organization_id=${org} and o.id=${id.data} and o.pix_environment=${env} and o.pay_method='pix'
      and (o.provider_payment=${provider} or (o.provider_payment is null and o.was_pix_requested)) for update of o`;
    if(!row) return false;
    try {
      // Webhooks can arrive out of order, so take the current remote status while holding the row.
      const current=known&&row.provider===null?known:await requestAsaas(access,"/payments/"+encodeURIComponent(provider),paymentSchema);
      return current.id===provider&&await saveAuthoritative(tx,row,current);
    } catch(error) {
      if(error instanceof ProviderError&&error.httpStatus===404&&row.provider===provider&&row.payState==="pending"){
        await tx`update food_order set payment_state='failed' where organization_id=${org} and id=${row.id}`;
        return true;
      }
      throw error;
    }
  });
}
