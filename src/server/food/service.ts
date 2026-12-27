import { createHash } from "node:crypto";
import type { ISql } from "postgres";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { foodStates, priceFoodCart, recipeSchema, FoodError, type Checkout, type FoodLine, type Product } from "@/lib/food";
import { dayIsoInTz, timeInTz, zonedWallClockToUtc } from "@/lib/time/slots";

export type Shop = {
  id:string; org:string; slug:string; name:string; description:string; phone:string; timezone:string; logo:string; pickupAddress:string; notify:boolean;
  published:boolean; paused:boolean; pickup:boolean; onsite:boolean; pix:"sandbox"|"production"|null;
  prep:number; capacity:number; opens:string; closes:string; weekdays:number[]; scheduled:boolean;
  merchant:string|null; synced:string|null; syncError:string|null;
};
export type Zone = {id:string;name:string;first:number;last:number;fee:number;minutes:number;active:boolean};
export type OrderState = keyof typeof foodStates;
export type Order = {
  id:string; org:string; shop:string; number:string; buyer:string; phone:string; address:string; fulfillment:"pickup"|"delivery"|"table";
  source:"web"|"whatsapp"|"ifood"; payment:"pix"|"onsite"|"ifood"; payState:string; state:OrderState; lines:FoodLine[];
  subtotal:number; fee:number; total:number; notes:string; scheduled:string|null; estimate:string; at:string; completed:string|null;
  contact:string|null; conversation:string|null; provider:string|null; paymentUrl:string|null; external:string|null;
  owner:"store"|"ifood"; command:string|null; commandAt:string|null; pix:"production"|"sandbox"|null;
};
const fields=(sql:ISql)=>sql`s.id,s.organization_id as org,s.slug,s.name,s.description,s.phone,s.timezone,s.logo,s.pickup_address as "pickupAddress",s.notify_whatsapp as notify,s.published,s.paused,s.pickup,
  s.pay_at_store as onsite,s.pix_environment as pix,s.prep_minutes as prep,s.capacity,s.opens_at::text as opens,s.closes_at::text as closes,
  s.weekdays,s.scheduled,s.ifood_merchant as merchant,s.ifood_synced_at::text as synced,s.ifood_error as "syncError"`;
export const orderFields=(sql:ISql)=>sql`o.id,o.organization_id as org,o.shop_id as shop,o.number::text,o.buyer_name as buyer,o.buyer_phone as phone,
  o.address,o.fulfillment,o.source,o.pay_method as payment,o.payment_state as "payState",o.state,o.lines::text,o.subtotal,o.delivery_fee as fee,
  o.total,o.notes,o.scheduled_at::text as scheduled,o.estimate_at::text as estimate,o.created_at::text as at,o.completed_at::text as completed,
  o.contact_id as contact,o.conversation_id as conversation,o.provider_payment as provider,o.external_id as external,o.delivery_owner as owner,
  o.remote_command as command,o.remote_command_at::text as "commandAt",o.pix_environment as pix,o.payment_url as "paymentUrl"`;
export const productionStates = ["new","preparing","ready","dispatched"] as const;
function order(row:Omit<Order,"lines">&{lines:string}):Order {
  return {...row,lines:JSON.parse(row.lines) as FoodLine[]};
}
export async function foodShops(org:string) {
  const sql=getSql();
  return sql<Shop[]>`select ${fields(sql)} from food_shop s where organization_id=${org} order by name,id`;
}
export async function publishedShop(slug:string) {
  const sql=getSql();
  const [shop]=await sql<Shop[]>`select ${fields(sql)} from food_shop s join settings_module m on m.organization_id=s.organization_id and m.module='food'
      where s.slug=${slug} and s.published`;
  return shop??null;
}
async function products(sql:ISql,shop:string,publicOnly:boolean){
  const records=await sql<(Omit<Product,"recipe">&{recipe:string})[]>`select id,name,category,description,photo,price,available,recipe::text
    from food_product where shop_id=${shop} and (${!publicOnly} or available) order by category,name,id limit 400`;
  return records.map(row=>({...row,recipe:recipeSchema.parse(JSON.parse(row.recipe))}));
}
async function zones(sql:ISql,shop:string){
  return sql<Zone[]>`select id,name,cep_from as first,cep_through as last,fee,delivery_minutes as minutes,active
    from food_zone where shop_id=${shop} order by cep_through-cep_from,id limit 100`;
}
export async function foodCatalog(shop:string,publicOnly=true) {
  const sql=getSql();
  const [menu,delivery]=await Promise.all([products(sql,shop,publicOnly),zones(sql,shop)]);
  return {menu,delivery:publicOnly?delivery.filter(zone=>zone.active):delivery};
}
export const orderPageSize=25;

type FoodQueueFilter = {
  search: string;
  source?: Order["source"];
  late?: boolean;
};

const overdue = (sql:ISql) => sql`o.state in ('new','preparing','ready','dispatched')
  and coalesce(o.scheduled_at,o.estimate_at)<now()`;

// A contagem e a lista compartilham loja, cliente, origem e busca.
function queueScope(sql:ISql,org:string,shop:string,contact?:string,filters?:FoodQueueFilter) {
  const search=filters?.search.replace(/^#(?=\d)/,"");
  return sql`o.organization_id=${org} and o.shop_id=${shop}
    ${contact?sql`and o.contact_id=${contact}`:sql``}
    ${filters?.source?sql`and o.source=${filters.source}`:sql``}
    ${search?sql`and (strpos(translate(lower(o.buyer_name),'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),
      ${search.toLowerCase().normalize("NFD").replace(/\p{M}/gu,"")})>0 or o.number::text=${search})`:sql``}`;
}

export async function staffOrders(org:string,shop:string,contact?:string,filters?:FoodQueueFilter & {
  state?:OrderState; page:number;
}){
  const sql=getSql();
  const items=await sql<(Omit<Order,"lines">&{lines:string;late:boolean})[]>`select ${orderFields(sql)},(${overdue(sql)}) as late from food_order o
    where ${queueScope(sql,org,shop,contact,filters)}
      ${filters?.state?sql`and o.state=${filters.state}`:sql``}
      ${filters?.late?sql`and ${overdue(sql)}`:sql``}
    order by
      case when state in ('new','preparing','ready','dispatched') then 0 when state='awaiting' then 1 else 2 end,
      case when state in ('new','preparing','ready','dispatched') then coalesce(scheduled_at,estimate_at) end,
      created_at desc,o.id
    limit ${filters?orderPageSize+1:170} offset ${filters?(filters.page-1)*orderPageSize:0}`;
  return items.map(row=>({...order(row),late:row.late}));
}

export async function foodQueueTotals(org:string,shop:string,contact?:string,filters?:FoodQueueFilter){
  const sql=getSql();
  const [row]=await sql<{new:number;preparing:number;ready:number;dispatched:number;late:number}[]>`select
    count(*) filter(where state='new')::int as "new",
    count(*) filter(where state='preparing')::int as preparing,
    count(*) filter(where state='ready')::int as ready,
    count(*) filter(where state='dispatched')::int as dispatched,
    count(*) filter(where ${overdue(sql)})::int as late
    from food_order o where ${queueScope(sql,org,shop,contact,filters)}
      and state in ('new','preparing','ready','dispatched')`;
  return row;
}

// A ficha permanece aberta quando uma transição tira o pedido da fila filtrada.
export async function staffOrderDetail(org:string,shop:string,id:string,contact?:string){
  const sql=getSql();
  const [raw]=await sql<(Omit<Order,"lines">&{lines:string})[]>`select ${orderFields(sql)}
    from food_order o where o.organization_id=${org} and o.shop_id=${shop} and o.id=${id}
    ${contact?sql`and o.contact_id=${contact}`:sql``}`;
  if(!raw)return null;
  const events=await sql<{id:string;state:OrderState|"receipt";at:string}[]>`
    select id::text,state,created_at::text as at from food_event
    where organization_id=${org} and order_id=${raw.id} order by created_at,food_event.id limit 60`;
  return {...order(raw),events};
}

export async function findFoodOrder(shop:string,id:string){
  const sql=getSql();
  const [row]=await sql<(Omit<Order,"lines">&{lines:string})[]>`select ${orderFields(sql)} from food_order o where shop_id=${shop} and id=${id} and source<>'ifood'`;
  return row?order(row):null;
}

export function accepting(shop:Shop, at:Date) {
  const weekday=new Date(dayIsoInTz(at,shop.timezone)+"T12:00:00Z").getUTCDay()||7;
  const clock=timeInTz(at.toISOString(),shop.timezone);
  return !shop.paused&&shop.weekdays.includes(weekday)&&clock>=shop.opens.slice(0,5)&&clock<=shop.closes.slice(0,5);
}
export function foodQuote(shop:Shop,input:Checkout,catalog:Product[],delivery:Zone[],now=new Date()){
  const {lines,subtotal}=priceFoodCart(input.cart,catalog);
  if(shop.paused) throw new FoodError("A loja pausou os pedidos.");
  const slot=input.scheduledAt ? zonedWallClockToUtc(input.scheduledAt.slice(0,10),input.scheduledAt.slice(11),shop.timezone) : null;
  if(input.scheduledAt&&(!shop.scheduled||!slot||slot.getTime()<now.getTime()+shop.prep*60000||slot.getTime()>now.getTime()+14*86400000)){
    throw new FoodError("Escolha um horário futuro dentro das próximas duas semanas, com antecedência para o preparo.");
  }
  if(!accepting(shop,slot??now)) throw new FoodError("A loja está fechada no horário escolhido.");
  if(input.fulfillment==="pickup"&&!shop.pickup) throw new FoodError("A retirada está indisponível.");
  const zip=input.zip??"";
  const zone=input.fulfillment==="delivery"&&zip.length===8?delivery.find(value=>value.active&&value.first<=Number(zip)&&value.last>=Number(zip)):null;
  if(input.fulfillment==="delivery"&&(!zone||!input.address||input.address.length<8)) throw new FoodError("Informe um endereço e um CEP atendido pela loja.");
  if(input.payment==="onsite"&&!shop.onsite||input.payment==="pix"&&!shop.pix) throw new FoodError("Forma de pagamento indisponível.");
  if(input.payment==="pix"&&!/^(?:\d{11}|\d{14})$/.test(input.document??"")) throw new FoodError("Informe o CPF ou CNPJ para pagar via Pix.");
  const fee=zone?.fee??0;
  const estimate=slot??new Date(now.getTime()+(shop.prep+(zone?.minutes??0))*60000);
  return {lines,subtotal,fee,total:subtotal+fee,slot,estimate,zip};
}

export async function checkoutFood(slug:string,input:Checkout,expectedTotal:number) {
  const sql=getSql();
  const fingerprint=createHash("sha256").update(JSON.stringify([input.cart,input.buyer,input.phone,input.fulfillment,input.payment,input.zip,input.address,input.scheduledAt,input.note,expectedTotal,input.prefill])).digest("hex");
  return sql.begin(async tx=>{
    const [shop]=await tx<Shop[]>`select ${fields(tx)} from food_shop s join settings_module m on m.organization_id=s.organization_id and m.module='food'
      where s.slug=${slug} and s.published for update of s`;
    if(!shop) throw new FoodError("Cardápio indisponível.");
    const [existing]=await tx<{id:string;fingerprint:string}[]>`select id,request_fingerprint as fingerprint from food_order where shop_id=${shop.id} and request_id=${input.requestId}`;
    if(existing){
      if(existing.fingerprint!==fingerprint) throw new FoodError("Esse pedido já foi enviado com outros dados. Abra o acompanhamento ou inicie outro pedido.");
      return existing.id;
    }
    const [menu,delivery]=await Promise.all([products(tx,shop.id,true),zones(tx,shop.id)]);
    const quote=foodQuote(shop,input,menu,delivery);
    if(quote.total!==expectedTotal) throw new FoodError("O total mudou. Revise o carrinho antes de confirmar.");
    const [used]=await tx<{total:number}[]>`select count(*)::int as total from food_order where shop_id=${shop.id}
      and (state in ('new','preparing','ready','dispatched') or (state='awaiting' and created_at>now()-interval '20 minutes'))
      and ${quote.slot
        ? tx`scheduled_at>=${new Date(quote.slot.valueOf()-15*60000).toISOString()}::timestamptz and scheduled_at<${new Date(quote.slot.valueOf()+15*60000).toISOString()}::timestamptz`
        : tx`(scheduled_at is null or scheduled_at<now()+(${shop.prep} * interval '1 minute'))`}`;
    if((used?.total??0)>=shop.capacity) throw new FoodError("A cozinha atingiu a capacidade. Escolha outro horário ou tente novamente daqui a pouco.");
    const [prefill]=input.prefill?await tx<{conversation:string;contact:string;phone:string|null}[]>`
      select t.id as conversation,t.contact_id as contact,p.phone from food_cart c
      join conversation t on t.organization_id=c.organization_id and t.id=c.conversation_id and not t.is_test
      join contact p on p.organization_id=t.organization_id and p.id=t.contact_id and p.archived_at is null
      where c.shop_id=${shop.id} and c.id=${input.prefill} and c.expires_at>now()` : [];
    // Match the buyer against the original conversation before linking the CRM contact.
    const sender=prefill?.phone?.replace(/\D/g,"").replace(/^55(?=\d{10,11}$)/,"")===input.phone ? prefill : null;
    const state=input.payment==="pix"?"awaiting":"new";
    const payer=input.payment==="pix"
      ? JSON.stringify(encryptSecret(JSON.stringify({name:input.buyer,cpfCnpj:input.document,phone:"55"+input.phone})))
      : null;
    const [created]=await tx<{id:string}[]>`insert into food_order(
      organization_id,shop_id,request_id,request_fingerprint,source,buyer_name,buyer_phone,contact_id,conversation_id,address,
      fulfillment,pay_method,payment_state,state,lines,subtotal,delivery_fee,total,scheduled_at,estimate_at,notes,pix_environment,pix_payer)
      values(${shop.org},${shop.id},${input.requestId},${fingerprint},${sender?"whatsapp":"web"},${input.buyer},${input.phone},
        ${sender?.contact??null},${sender?.conversation??null},${input.fulfillment==="delivery"?input.address+" · CEP "+quote.zip:""},
        ${input.fulfillment},${input.payment},${input.payment==="pix"?"pending":"onsite"},${state},
        ${JSON.stringify(quote.lines)}::text::jsonb,${quote.subtotal},${quote.fee},${quote.total},
        ${quote.slot?.toISOString()??null}::timestamptz,${quote.estimate.toISOString()}::timestamptz,
        ${input.note},${input.payment==="pix"?shop.pix:null},${payer}::text::jsonb) returning id`;
    if(!created) throw new FoodError("Não foi possível registrar o pedido.");
    await appendFoodEvent(tx,shop.org,created.id,state,"checkout");
    return created.id;
  });
}
export async function appendFoodEvent(sql:ISql,org:string,id:string,state:string,actor:string){
  await sql`insert into food_event(organization_id,order_id,state,actor) values(${org},${id},${state},${actor})`;
}
export function nextFoodStates(item:Pick<Order,"state"|"fulfillment"|"owner"|"source"|"payState">):OrderState[] {
  if(item.source==="ifood"){
    if(item.state==="new") return ["preparing","cancelled"];
    if(item.state==="preparing") return ["ready","cancelled"];
    if(item.state==="ready"&&item.fulfillment==="delivery"&&item.owner==="store") return ["dispatched"];
    return [];
  }
  if(item.state==="awaiting") return ["cancelled"];
  if(item.state==="new") return ["preparing","cancelled"];
  if(item.state==="preparing") return ["ready","cancelled"];
  if(item.state==="ready") return item.fulfillment==="delivery"?["dispatched","cancelled"]:["completed","cancelled"];
  if(item.state==="dispatched") return ["completed"];
  return [];
}
export async function transitionFood(org:string,shop:string,id:string,next:OrderState,actor:string){
  const sql=getSql();
  return sql.begin(async tx=>{
    const [raw]=await tx<(Omit<Order,"lines">&{lines:string})[]>`select ${orderFields(tx)} from food_order o
      where id=${id} and organization_id=${org} and shop_id=${shop} for update`;
    if(!raw||raw.source==="ifood") throw new FoodError("Pedido indisponível neste fluxo.");
    if(raw.state===next) return false;
    if(!nextFoodStates(raw).includes(next)) throw new FoodError("A etapa mudou. Atualize a fila antes de operar.");
    if(next==="completed"&&raw.payState==="onsite") throw new FoodError("Confirme o pagamento antes de concluir.");
    await tx`update food_order set state=${next},completed_at=case when ${next==="completed"} then now() else completed_at end,
      updated_at=now(),payment_state=case when ${next==="cancelled"} and payment_state='paid' then 'review' else payment_state end
      where organization_id=${org} and id=${id}`;
    await appendFoodEvent(tx,org,id,next,actor);
    return true;
  });
}
export async function receiveOnsite(org:string,shop:string,id:string,actor:string) {
  await getSql().begin(async tx=>{
    const changed=await tx`update food_order set payment_state='paid',updated_at=now()
      where organization_id=${org} and shop_id=${shop} and id=${id} and pay_method='onsite' and state not in ('cancelled','awaiting')
      and payment_state='onsite' returning id`;
    if(changed.length) await appendFoodEvent(tx,org,id,"receipt",actor);
  });
}

export async function foodMetrics(org:string,shop?:string){
  const sql=getSql(),scope=shop?sql`and o.shop_id=${shop}`:sql``;
  const [summary,items]=await Promise.all([
    sql<{orders:number;revenue:number;average:number;prepared:number}[]>`
      select count(*) filter(where state not in ('cancelled','awaiting'))::int as orders,
        coalesce(sum(total) filter(where payment_state='paid' and state<>'cancelled'),0)::float8 as revenue,
        coalesce(avg(total) filter(where payment_state='paid' and state<>'cancelled'),0)::float8 as average,
        coalesce(avg(extract(epoch from (
          (select min(e.created_at) from food_event e where e.order_id=o.id and e.state='ready')
          - (select min(e.created_at) from food_event e where e.order_id=o.id and e.state='preparing')
        ))/60),0)::float8 as prepared
      from food_order o where organization_id=${org} ${scope} and created_at>=now()-interval '30 days'`,
    sql<{name:string;qty:number}[]>`select item->>'name' as name,sum((item->>'qty')::int)::int as qty
      from food_order o cross join lateral jsonb_array_elements(o.lines) item
      where o.organization_id=${org} ${scope} and o.created_at>=now()-interval '30 days' and o.state not in ('cancelled','awaiting')
      group by name order by qty desc,name limit 8`,
  ]);
  return {summary:summary[0]??{orders:0,revenue:0,average:0,prepared:0},items};
}
