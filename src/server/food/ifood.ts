import { randomUUID } from "node:crypto";
import { z } from "zod";
import { decryptSecret, encryptSecret, type EncryptedValue } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { FoodError, type FoodLine } from "@/lib/food";
import { appendFoodEvent, nextFoodStates, orderFields, type Order, type OrderState } from "./service";

const root="https://merchant-api.ifood.com.br";
const credentials=z.object({clientId:z.string().trim().min(6).max(200),clientSecret:z.string().trim().min(8).max(500)});
type Credentials=z.infer<typeof credentials>;
type Store={org:string;shop:string;merchant:string;secret:string};
const tokens=new Map<string,{secret:string;value:string;until:number}>();
export const ifoodOn=()=>process.env.IFOOD_FOOD_ENABLED==="1";
async function call(path:string,options:RequestInit){
  return fetch(root+path,{...options,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(12000)});
}
async function token(store:Store){
  const cached=tokens.get(store.shop);
  if(cached?.secret===store.secret&&cached.until>Date.now()) return cached.value;
  const config=credentials.parse(JSON.parse(decryptSecret(JSON.parse(store.secret) as EncryptedValue)));
  const response=await call("/authentication/v1.0/oauth/token",{
    method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},
    body:new URLSearchParams({grantType:"client_credentials",...config}),
  });
  if(!response.ok) throw new FoodError("O iFood recusou a conexão. Confira as credenciais e a autorização da loja.");
  const data=z.object({accessToken:z.string().min(1).max(8000),expiresIn:z.number().int().positive()}).parse(await response.json());
  if(tokens.size>500) tokens.clear();
  tokens.set(store.shop,{secret:store.secret,value:data.accessToken,until:Date.now()+Math.max(1,data.expiresIn-60)*1000});
  return data.accessToken;
}
async function api(store:Store,path:string,body?:unknown){
  const response=await call(path,{method:body===undefined?"GET":"POST",headers:{
    authorization:"Bearer "+await token(store),accept:"application/json","content-type":"application/json","x-polling-merchants":store.merchant,
  }, ...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(response.status===401) tokens.delete(store.shop);
  if(!response.ok) throw new FoodError("O iFood retornou HTTP "+response.status+".");
  if(response.status===204) return null;
  const text=await response.text();
  return text?JSON.parse(text):null;
}
const storeSelect=`s.organization_id as org,s.id as shop,s.ifood_merchant as merchant,s.ifood_credentials::text as secret`;
export async function configureIFood(org:string,shop:string,merchant:string,config:Credentials|null){
  if(!config){
    await getSql()`update food_shop set ifood_credentials=null,ifood_merchant=null,ifood_error=null where organization_id=${org} and id=${shop}`;
    tokens.delete(shop);
    return;
  }
  if(!ifoodOn()) throw new FoodError("Habilite IFOOD_FOOD_ENABLED no ambiente homologado para conectar a loja.");
  const secret=JSON.stringify(encryptSecret(JSON.stringify(credentials.parse(config))));
  await api({org,shop,merchant,secret},"/merchant/v1.0/merchants/"+encodeURIComponent(merchant));
  await getSql()`update food_shop set ifood_credentials=${secret}::text::jsonb,ifood_merchant=${merchant},ifood_error=null
    where organization_id=${org} and id=${shop}`;
}
async function getStore(org:string,shop:string){
  const sql=getSql();
  const [store]=await sql<Store[]>`select ${sql.unsafe(storeSelect)} from food_shop s
    join settings_module m on m.organization_id=s.organization_id and m.module='food'
    where s.organization_id=${org} and s.id=${shop} and s.ifood_credentials is not null`;
  if(!store||!ifoodOn()) throw new FoodError("Conecte uma loja homologada do iFood.");
  return store;
}

const inbound=z.object({
  id:z.string().min(1).max(160),orderId:z.uuid(),merchantId:z.uuid(),
  code:z.string(),fullCode:z.string(),createdAt:z.iso.datetime({offset:true}),metadata:z.record(z.string(),z.unknown()).optional(),
});
const item=z.object({
  name:z.string().min(1).max(220),quantity:z.number().int().positive(),
  unitPrice:z.number().nonnegative().optional(),price:z.number().nonnegative().optional(),observations:z.string().optional(),
  options:z.array(z.object({name:z.string().max(220),quantity:z.number().int().positive().optional()})).optional(),
});
const details=z.object({
  id:z.uuid(),merchant:z.object({id:z.uuid()}),orderType:z.enum(["DELIVERY","TAKEOUT","DINE_IN"]),
  createdAt:z.iso.datetime({offset:true}),preparationStartDateTime:z.iso.datetime({offset:true}).nullish(),
  customer:z.object({name:z.string(),phone:z.object({number:z.string()}).optional()}).nullish(),
  delivery:z.object({
    deliveredBy:z.string().optional(),deliveryDateTime:z.iso.datetime({offset:true}).optional(),
    deliveryAddress:z.object({formattedAddress:z.string().optional(),streetName:z.string().optional(),streetNumber:z.string().optional(),
      neighborhood:z.string().optional(),complement:z.string().optional(),reference:z.string().optional()}).optional(),
  }).nullish(),
  takeout:z.object({takeoutDateTime:z.iso.datetime({offset:true}).optional()}).nullish(),
  schedule:z.object({deliveryDateTimeStart:z.iso.datetime({offset:true}).optional()}).nullish(),
  items:z.array(item).min(1),total:z.object({subTotal:z.number().nonnegative(),deliveryFee:z.number().nonnegative(),orderAmount:z.number().nonnegative()}),
  payments:z.object({methods:z.array(z.object({method:z.string(),prepaid:z.boolean().optional(),cash:z.object({changeFor:z.number().optional()}).nullish()}))}).optional(),
});
type Event=z.infer<typeof inbound>;
const stateFor:Record<string,OrderState>={
  PLACED:"new",CONFIRMED:"new",PREPARATION_STARTED:"preparing",READY_TO_PICKUP:"ready",SEPARATION_ENDED:"ready",
  DISPATCHED:"dispatched",CONCLUDED:"completed",DELIVERED:"completed",CANCELLED:"cancelled",
};
const orderRank:Record<OrderState,number>={awaiting:0,new:1,preparing:2,ready:3,dispatched:4,completed:5,cancelled:6};

async function consume(store:Store,event:Event){
  const stage=stateFor[event.fullCode];
  const pg=getSql();
  const [known]=await pg<{id:string}[]>`select id from food_order where organization_id=${store.org} and shop_id=${store.shop} and external_id=${event.orderId}`;
  const remote=stage&&!known?details.parse(await api(store,"/order/v1.0/orders/"+event.orderId)):null;
  if(remote&&(remote.id!==event.orderId||remote.merchant.id!==store.merchant)) throw new FoodError("O pedido não corresponde à loja integrada.");
  await pg.begin(async tx=>{
    await tx`select pg_advisory_xact_lock(hashtextextended(${event.orderId},117))`;
    const [receipt]=await tx`insert into food_ifood_event(organization_id,shop_id,event_id) values(${store.org},${store.shop},${event.id}) on conflict do nothing returning event_id`;
    if(!receipt) return;
    const [order]=await tx<{id:string;state:OrderState;last:string|null;command:string|null}[]>`
      select id,state,remote_changed_at::text as last,remote_command as command from food_order
      where organization_id=${store.org} and shop_id=${store.shop} and external_id=${event.orderId} for update`;
    if(stage&&remote&&!order){
      const fulfillment=remote.orderType==="DELIVERY"?"delivery":remote.orderType==="TAKEOUT"?"pickup":"table";
      const address=remote.delivery?.deliveryAddress;
      const formatted=address?.formattedAddress||[address?.streetName,address?.streetNumber,address?.neighborhood].filter(Boolean).join(", ");
      const notes=remote.payments?.methods.map(method=>[
        method.method,method.prepaid?"Pago no app":"Na entrega",
        method.cash?.changeFor?"Troco para R$ "+method.cash.changeFor.toFixed(2):"",
      ].filter(Boolean).join(" · ")).join("; ")??"";
      const lines:FoodLine[]=remote.items.map(line=>({name:line.name,qty:line.quantity,cents:Math.round((line.unitPrice??line.price??0)*100),size:"",
        extras:line.options?.map(option=>(option.quantity??1)+"× "+option.name)??[],note:line.observations??""}));
      const [created]=await tx<{id:string}[]>`insert into food_order(organization_id,shop_id,external_id,request_id,source,
        buyer_name,buyer_phone,address,fulfillment,delivery_owner,pay_method,payment_state,state,lines,subtotal,delivery_fee,total,
        scheduled_at,estimate_at,notes,remote_changed_at,created_at,completed_at)
        values(${store.org},${store.shop},${event.orderId},${randomUUID()},'ifood',${remote.customer?.name??"Cliente iFood"},${remote.customer?.phone?.number??""},
          ${[formatted,address?.complement,address?.reference].filter(Boolean).join(" · ")},${fulfillment},${remote.delivery?.deliveredBy==="MERCHANT"?"store":"ifood"},
          'ifood',${remote.payments?.methods.length && remote.payments.methods.every(method=>method.prepaid)?"paid":"onsite"},${stage},
          ${JSON.stringify(lines)}::text::jsonb,${Math.round(remote.total.subTotal*100)},${Math.round(remote.total.deliveryFee*100)},${Math.round(remote.total.orderAmount*100)},
          ${remote.schedule?.deliveryDateTimeStart??null}::timestamptz,
          ${remote.delivery?.deliveryDateTime??remote.takeout?.takeoutDateTime??remote.schedule?.deliveryDateTimeStart??remote.createdAt}::timestamptz,
          ${notes},${event.createdAt}::timestamptz,${remote.createdAt}::timestamptz,case when ${stage==="completed"} then now() else null end) returning id`;
      if(created) await appendFoodEvent(tx,store.org,created.id,stage,"ifood");
      return;
    }
    if(!order) {
      if(event.fullCode==="HANDSHAKE_DISPUTE"||event.fullCode==="HANDSHAKE_SETTLEMENT") throw new FoodError("Negociação aguarda o pedido original.");
      return;
    }
    if(event.fullCode==="HANDSHAKE_DISPUTE"){
      const d=z.object({id:z.uuid(),message:z.string().max(2000).default(""),expiresAt:z.iso.datetime({offset:true}),
        metadata:z.object({acceptCancellationReasons:z.array(z.string()).optional()}).optional()}).parse(event.metadata);
      await tx`insert into food_ifood_dispute(organization_id,order_id,dispute_id,message,reasons,deadline)
        values(${store.org},${order.id},${d.id},${d.message},${tx.array(d.metadata?.acceptCancellationReasons??[])}::text[],${d.expiresAt}::timestamptz)
        on conflict do nothing`;
      return;
    }
    if(event.fullCode==="HANDSHAKE_SETTLEMENT"){
      const d=z.object({disputeId:z.uuid(),status:z.string().max(80)}).parse(event.metadata);
      await tx`update food_ifood_dispute set resolution=${d.status} where organization_id=${store.org} and order_id=${order.id} and dispute_id=${d.disputeId}`;
      return;
    }
    if(event.fullCode==="CANCELLATION_REQUEST_FAILED"){
      await tx`update food_order set remote_command=null,remote_command_at=null where id=${order.id} and remote_command='cancelled'`;
      return;
    }
    if(!stage||(order.last!==null&&Date.parse(order.last)>Date.parse(event.createdAt))||orderRank[stage]<orderRank[order.state]) return;
    const resolved=order.command===stage||stage==="cancelled"||stage==="completed"||(event.fullCode==="CONFIRMED"&&order.command==="confirm");
    await tx`update food_order set state=${stage},remote_changed_at=${event.createdAt}::timestamptz,updated_at=now(),
      remote_command=case when ${resolved} then null else remote_command end,
      remote_command_at=case when ${resolved} then null else remote_command_at end,
      completed_at=case when ${stage==="completed"} then coalesce(completed_at,now()) else completed_at end,
      payment_state=case when ${stage==="completed"} and payment_state='onsite' then 'paid' else payment_state end
      where id=${order.id}`;
    if(stage!==order.state)await appendFoodEvent(tx,store.org,order.id,stage,"ifood");
  });
}

export async function pollIFood(scope?:{org:string;shop:string}){
  if(!ifoodOn()){
    if(scope)throw new FoodError("A integração com o iFood está desativada.");
    return;
  }
  const pg=getSql();
  // Claim a polling round using a persisted timestamp so another replica cannot compete.
  const batch=await pg<Store[]>`update food_shop s set ifood_synced_at=now()
    where s.id in (select t.id from food_shop t join settings_module m on m.organization_id=t.organization_id and m.module='food'
      where t.ifood_merchant is not null and t.ifood_credentials is not null
      ${scope?pg`and t.organization_id=${scope.org} and t.id=${scope.shop}`:pg``}
      and (t.ifood_synced_at is null or t.ifood_synced_at<now()-interval '29 seconds')
      order by t.ifood_synced_at asc nulls first limit 8 for update of t skip locked)
    returning ${pg.unsafe(storeSelect)}`;
  if(scope&&!batch.length)throw new FoodError("A loja não está conectada ou foi consultada há menos de 30 segundos.");
  const results=await Promise.allSettled(batch.map(async store=>{
    try{
      const result=await api(store,"/events/v1.0/events:polling");
      const events=z.array(z.unknown()).parse(result??[]);
      const confirmed: string[]=[];
      let failed=false;
      for(const raw of events){
        const event=inbound.safeParse(raw);
        if(!event.success||event.data.merchantId!==store.merchant) continue;
        try {await consume(store,event.data);confirmed.push(event.data.id);}
        catch {failed=true;}
      }
      if(confirmed.length) await api(store,"/events/v1.0/events/acknowledgment",confirmed.map(id=>({id})));
      if(failed)throw new FoodError("Há eventos aguardando nova tentativa.");
      await pg`update food_shop set ifood_error=null where organization_id=${store.org} and id=${store.shop}`;
    }catch(error){
      const failure=error instanceof FoodError?error:new FoodError("Falha ao sincronizar pedidos.");
      await pg`update food_shop set ifood_error=${failure.message} where organization_id=${store.org} and id=${store.shop}`;
      throw failure;
    }
  }));
  if(scope&&results[0]?.status==="rejected")throw results[0].reason;
}

export async function ifoodReasons(org:string,shop:string,id:string){
  const store=await getStore(org,shop);
  const [row]=await getSql()<{external:string}[]>`select external_id as external from food_order where organization_id=${org} and shop_id=${shop} and id=${id} and source='ifood'`;
  if(!row) return [];
  const reason=z.object({cancelCode:z.string().optional(),reason:z.string().optional(),code:z.string().optional(),description:z.string().optional()});
  const data=z.array(reason).parse(await api(store,"/order/v1.0/orders/"+row.external+"/cancellationReasons"));
  return data.flatMap(item=>{
    const code=item.cancelCode??item.code;
    return code?[{code,label:item.reason??item.description??code}]:[];
  });
}
export async function ifoodCommand(org:string,shop:string,id:string,next:OrderState|"confirm",reason?:string){
  const store=await getStore(org,shop);
  const pg=getSql();
  const external=await pg.begin(async tx=>{
    const [row]=await tx<Order[]>`select ${orderFields(tx)} from food_order o where organization_id=${org} and shop_id=${shop} and id=${id} and source='ifood' for update`;
    if(!row?.external) throw new FoodError("Pedido do iFood indisponível.");
    if(next==="confirm"?row.state!=="new":!nextFoodStates(row).includes(next)) throw new FoodError("Etapa indisponível.");
    if(row.command&&row.commandAt&&Date.now()-Date.parse(row.commandAt)<60_000) throw new FoodError("Aguardando confirmação do iFood.");
    if(next==="cancelled"&&!reason) throw new FoodError("Selecione o motivo informado pelo iFood.");
    if(next==="cancelled"&&!(await ifoodReasons(org,shop,id)).some(item=>item.code===reason)) throw new FoodError("Motivo de cancelamento indisponível.");
    await tx`update food_order set remote_command=${next},remote_command_at=now() where id=${id}`;
    return row.external;
  });
  const operation={confirm:"confirm",preparing:"startPreparation",ready:"readyToPickup",dispatched:"dispatch",cancelled:"requestCancellation"}[next as "confirm"|"preparing"|"ready"|"dispatched"|"cancelled"];
  if(!operation) throw new FoodError("Etapa indisponível.");
  await api(store,"/order/v1.0/orders/"+external+"/"+operation,next==="cancelled"?{cancellationCode:reason}:next==="dispatched"?{deliveredBy:"MERCHANT"}:{});
}

export async function ifoodDisputes(org:string,shop:string){
  return getSql()<{id:string;order:string;message:string;reasons:string[];deadline:string;resolution:string|null}[]>`
    select d.dispute_id as id,d.order_id as "order",d.message,d.reasons,d.deadline::text,d.resolution
    from food_ifood_dispute d join food_order o on o.organization_id=d.organization_id and o.id=d.order_id
    where d.organization_id=${org} and o.shop_id=${shop} and d.resolution is null order by d.deadline limit 30`;
}
export async function answerIFood(org:string,shop:string,id:string,decision:"accept"|"reject",reason:string){
  const store=await getStore(org,shop);
  await getSql().begin(async tx=>{
    const [row]=await tx<{id:string;reasons:string[]}[]>`select d.order_id as id,d.reasons from food_ifood_dispute d join food_order o on o.id=d.order_id
      where d.organization_id=${org} and o.shop_id=${shop} and d.dispute_id=${id} and d.resolution is null and d.deadline>now() for update of d`;
    if(!row) throw new FoodError("Essa negociação já terminou.");
    if(decision==="accept"&&row.reasons.length&&!row.reasons.includes(reason)) throw new FoodError("Selecione um motivo disponível.");
    await api(store,"/order/v1.0/disputes/"+id+"/"+decision,reason?{reason}:{});
    await tx`update food_ifood_dispute set resolution='Enviada' where organization_id=${org} and order_id=${row.id} and dispute_id=${id}`;
  });
}
