import { createHash } from "node:crypto";
import type { ISql } from "postgres";
import { getSql } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { foodStates, priceFoodCart, recipeSchema, FoodError, type Checkout, type FoodLine, type Product } from "@/lib/food";
import { dayIsoInTz, timeInTz, zonedWallClockToUtc } from "@/lib/time/slots";

export type Shop = {
  cover?:string; brand?:string; domain?:string; tables?:number; card?:boolean; cashback?:number; loyalty?:number; recover?:boolean; aiOrders?:boolean; foodTag?:string|null;
  id:string; org:string; slug:string; name:string; description:string; phone:string; timezone:string; logo:string; pickupAddress:string; notify:boolean;
  published:boolean; paused:boolean; pickup:boolean; onsite:boolean; pix:"sandbox"|"production"|null;
  prep:number; capacity:number; opens:string; closes:string; weekdays:number[]; scheduled:boolean;
  merchant:string|null; synced:string|null; syncError:string|null;
};
export type Zone = {id:string;name:string;first:number;last:number;fee:number;minutes:number;active:boolean};
export type OrderState = keyof typeof foodStates;
export type Order = {
  balance?:number; discount?:number; tableNumber?:number; rating?:number; feedback?:string; coupon?:string; earned?:number; points?:number;
  id:string; org:string; shop:string; number:string; buyer:string; phone:string; address:string; fulfillment:"pickup"|"delivery"|"table";
  source:"web"|"whatsapp"|"ifood"; payment:"card"|"pix"|"onsite"|"ifood"; payState:string; state:OrderState; lines:FoodLine[];
  subtotal:number; fee:number; total:number; notes:string; scheduled:string|null; estimate:string; at:string; completed:string|null;
  contact:string|null; conversation:string|null; provider:string|null; paymentUrl:string|null; external:string|null;
  owner:"store"|"ifood"; command:string|null; commandAt:string|null; pix:"production"|"sandbox"|null;
};
const fields=(sql:ISql)=>sql`s.cover,s.brand,s.domain,s.tables_count as tables,s.card_enabled as card,s.cashback,s.loyalty,s.recover,s.ai_orders as "aiOrders",s.food_tag as "foodTag",
  s.id,s.organization_id as org,s.slug,s.name,s.description,s.phone,s.timezone,s.logo,s.pickup_address as "pickupAddress",s.notify_whatsapp as notify,s.published,s.paused,s.pickup,
  s.pay_at_store as onsite,s.pix_environment as pix,s.prep_minutes as prep,s.capacity,s.opens_at::text as opens,s.closes_at::text as closes,
  s.weekdays,s.scheduled,s.ifood_merchant as merchant,s.ifood_synced_at::text as synced,s.ifood_error as "syncError"`;
export const orderFields=(sql:ISql)=>sql`o.discount,o.table_number as "tableNumber",o.coupon,o.rating,o.feedback,o.earned,o.points,o.id,o.organization_id as org,o.shop_id as shop,o.number::text,o.buyer_name as buyer,o.buyer_phone as phone,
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
  const records=await sql<(Omit<Product,"recipe">&{recipe:string})[]>`select id,name,category,description,photo,price,available,featured,combo,pizza,recipe::text ${publicOnly?sql``:sql`,cost`}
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
  board?:boolean;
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
      ${filters?.board?sql`and o.state in ('awaiting','new','preparing','ready','dispatched')`:sql``}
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
  const [row]=await sql<(Omit<Order,"lines">&{lines:string})[]>`select ${orderFields(sql)},case when o.state='completed' and o.payment_state='paid'
      then greatest(0,o.earned+o.points-coalesce((select sum(u.credit_used) from food_order u where u.shop_id=o.shop_id
        and u.credit_order=o.id and u.state<>'cancelled'),0))::int else 0 end as balance
    from food_order o where shop_id=${shop} and id=${id} and source<>'ifood'`;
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
  if(input.fulfillment==="table"&&(!input.tableNumber||input.tableNumber>(shop.tables??0)||slot)) throw new FoodError("Confira a mesa e selecione o atendimento imediato.");
  if(input.payment==="card"&&(!shop.card||!shop.pix)) throw new FoodError("O cartão está indisponível.");
  const zip=input.zip??"";
  const zone=input.fulfillment==="delivery"&&zip.length===8?delivery.find(value=>value.active&&value.first<=Number(zip)&&value.last>=Number(zip)):null;
  if(input.fulfillment==="delivery"&&(!zone||!input.address||input.address.length<8)) throw new FoodError("Informe um endereço e um CEP atendido pela loja.");
  if(input.payment==="onsite"&&!shop.onsite||input.payment==="pix"&&!shop.pix) throw new FoodError("Forma de pagamento indisponível.");
  if(input.payment!=="onsite"&&!/^(?:\d{11}|\d{14})$/.test(input.document??"")) throw new FoodError("Informe o CPF ou CNPJ para pagar online.");
  const fee=zone?.fee??0;
  const estimate=slot??new Date(now.getTime()+(shop.prep+(zone?.minutes??0))*60000);
  return {lines,subtotal,fee,total:subtotal+fee,slot,estimate,zip,discount:0,earned:0,points:0,creditUsed:0};
}

export async function pricedFoodQuote(shop:Shop,input:Checkout,catalog:Product[],delivery:Zone[],sql:ISql=getSql()){
  const q=foodQuote(shop,input,catalog,delivery);
  let couponDiscount=0;
  if(input.coupon){
    const [offer]=await sql<{kind:string;value:number;minimum:number}[]>`select kind,value,minimum from food_coupon
      where shop_id=${shop.id} and organization_id=${shop.org} and code=${input.coupon}
      and active and (expires_at is null or expires_at>now()) for share`;
    if(!offer||q.subtotal<offer.minimum||offer.kind==="delivery"&&!q.fee)
      throw new FoodError("Cupom inválido, expirado ou fora das condições desta compra.");
    couponDiscount=offer.kind==="delivery"?q.fee:offer.kind==="fixed"?Math.min(q.subtotal,offer.value):Math.floor(q.subtotal*offer.value/100);
    if(couponDiscount>=q.total) throw new FoodError("O desconto exige um saldo a pagar. Adicione outro item.");
  }
  if(input.credit){
    // O lock da loja no fechamento serializa o consumo do mesmo crédito por duas sacolas.
    const [loyal]=await sql<{balance:number}[]>`select (o.earned+o.points-coalesce((
      select sum(u.credit_used) from food_order u where u.shop_id=o.shop_id and u.credit_order=o.id and u.state<>'cancelled'
      ),0))::int balance from food_order o where o.organization_id=${shop.org} and o.shop_id=${shop.id}
      and o.id=${input.credit} and o.buyer_phone=${input.phone} and o.state='completed' and o.payment_state='paid' for share of o`;
    if(!loyal||loyal.balance<=0) throw new FoodError("Crédito indisponível para este pedido e telefone.");
    q.creditUsed=Math.min(loyal.balance,q.total-couponDiscount-1);
  }
  q.discount=couponDiscount+q.creditUsed;
  q.total-=q.discount;
  const base=Math.max(0,q.subtotal-q.discount);
  q.earned=Math.floor(base*(shop.cashback??0)/100);
  q.points=Math.floor(base/100)*(shop.loyalty??0);
  return q;
}

export async function checkoutFood(slug:string,input:Checkout,expectedTotal:number) {
  const sql=getSql();
  const fingerprint=createHash("sha256").update(JSON.stringify([input.cart,input.buyer,input.phone,input.fulfillment,input.payment,input.zip,input.address,input.scheduledAt,input.note,expectedTotal,input.prefill,input.tableNumber,input.coupon,input.credit])).digest("hex");
  return sql.begin(async tx=>{
    const [shop]=await tx<Shop[]>`select ${fields(tx)} from food_shop s join settings_module m on m.organization_id=s.organization_id and m.module='food'
      where s.slug=${slug} and s.published for update of s`;
    if(!shop) throw new FoodError("Cardápio indisponível.");
    const [existing]=await tx<{id:string;fingerprint:string}[]>`select id,request_fingerprint as fingerprint from food_order where shop_id=${shop.id} and request_id=${input.requestId}`;
    if(existing){
      if(existing.fingerprint!==fingerprint) throw new FoodError("Esse pedido já foi enviado com outros dados. Abra o acompanhamento ou inicie outro pedido.");
      return existing.id;
    }
    const [menu,delivery]=await Promise.all([products(tx,shop.id,false),zones(tx,shop.id)]);
    const quote=await pricedFoodQuote(shop,input,menu,delivery,tx);
    const costs=new Map(menu.map(p=>[p.id,p.cost]));
    let cost:number|null=0;
    for(const row of input.cart){
      const a=costs.get(row.product),b=row.half?costs.get(row.half):a;
      if(a==null||b==null){cost=null;break;}
      cost+=Math.round((a+b)*row.qty/2);
    }
    if(quote.total!==expectedTotal) throw new FoodError("O total mudou. Revise o carrinho antes de confirmar.");
    const [used]=await tx<{total:number}[]>`select count(*)::int as total from food_order where shop_id=${shop.id}
      and (state in ('new','preparing','ready','dispatched') or (state='awaiting' and created_at>now()-interval '20 minutes'))
      and ${quote.slot
        ? tx`scheduled_at>=${new Date(quote.slot.valueOf()-15*60000).toISOString()}::timestamptz and scheduled_at<${new Date(quote.slot.valueOf()+15*60000).toISOString()}::timestamptz`
        : tx`(scheduled_at is null or scheduled_at<now()+(${shop.prep} * interval '1 minute'))`}`;
    if((used?.total??0)>=shop.capacity) throw new FoodError("A cozinha atingiu a capacidade. Escolha outro horário ou tente novamente daqui a pouco.");
    const [prefill]=input.prefill?await tx<{conversation:string;contact:string;phone:string|null;channel:string}[]>`
      select t.id as conversation,t.channel,t.contact_id as contact,p.phone from food_cart c
      join conversation t on t.organization_id=c.organization_id and t.id=c.conversation_id and not t.is_test
      join contact p on p.organization_id=t.organization_id and p.id=t.contact_id and p.archived_at is null
      where c.organization_id=${shop.org} and c.shop_id=${shop.id} and c.id=${input.prefill} and c.expires_at>now()` : [];
    // Match the buyer against the original conversation before linking the CRM contact.
    const sender=prefill?.phone?.replace(/\D/g,"").replace(/^55(?=\d{10,11}$)/,"")===input.phone ? prefill : null;
    const online=input.payment!=="onsite";
    const state=online?"awaiting":"new";
    const payer=online
      ? JSON.stringify(encryptSecret(JSON.stringify({name:input.buyer,cpfCnpj:input.document,phone:"55"+input.phone})))
      : null;
    const [created]=await tx<{id:string}[]>`insert into food_order(
      organization_id,shop_id,request_id,request_fingerprint,source,buyer_name,buyer_phone,contact_id,conversation_id,address,
      fulfillment,pay_method,payment_state,state,lines,subtotal,delivery_fee,total,scheduled_at,estimate_at,notes,pix_environment,pix_payer,
      table_number,coupon,discount,credit_order,credit_used,earned,points,cart_id,cost)
      values(${shop.org},${shop.id},${input.requestId},${fingerprint},${sender?.channel==="whatsapp"?"whatsapp":"web"},${input.buyer},${input.phone},
        ${sender?.contact??null},${sender?.conversation??null},${input.fulfillment==="delivery"?input.address+" · CEP "+quote.zip:""},
        ${input.fulfillment},${input.payment},${online?"pending":"onsite"},${state},
        ${JSON.stringify(quote.lines.map((line,i)=>({...line,cartItem:input.cart[i]})))}::text::jsonb,${quote.subtotal},${quote.fee},${quote.total},
        ${quote.slot?.toISOString()??null}::timestamptz,${quote.estimate.toISOString()}::timestamptz,
        ${input.note},${online?shop.pix:null},${payer}::text::jsonb,
        ${input.fulfillment==="table"?input.tableNumber!:null},${input.coupon??null},${quote.discount},${input.credit??null},
        ${quote.creditUsed},${quote.earned},${quote.points},${prefill?input.prefill!:null},${cost}) returning id`;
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
    if(next!=="cancelled"&&raw.payment!=="onsite"&&raw.payState!=="paid") throw new FoodError("Confira o pagamento antes de prosseguir.");
    if(next==="completed"&&raw.payState!=="paid") throw new FoodError("Confirme o pagamento antes de concluir.");
    await tx`update food_order set state=${next},completed_at=case when ${next==="completed"} then now() else completed_at end,
      updated_at=now(),pix_payer=null,payment_state=case when ${next==="cancelled"} and payment_state='paid' then 'review' else payment_state end
      where organization_id=${org} and id=${id}`;
    await appendFoodEvent(tx,org,id,next,actor);
    if(next==="completed"&&raw.contact){
      await tx`with added as (
        insert into crm_contact_label(organization_id,contact_id,label_id)
        select s.organization_id,c.id,l.id from food_shop s
        join crm_label l on l.organization_id=s.organization_id and s.food_tag=l.id and crm_workflow_writable(l)
        join contact c on c.organization_id=s.organization_id and c.id=${raw.contact} and c.archived_at is null
        where s.organization_id=${org} and s.id=${shop} on conflict do nothing returning *
      ) insert into crm_label_history(organization_id,contact_id,label_id,added,actor)
        select organization_id,contact_id,label_id,true,'Cardápio · pedido concluído' from added`;
    }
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

export async function orderEvents(shop:Shop,id:string){
  return getSql()<{state:OrderState;at:string}[]>`select e.state,e.created_at::text as at from food_event e
    join food_order o on o.id=e.order_id and o.organization_id=e.organization_id
    where o.organization_id=${shop.org} and o.shop_id=${shop.id} and o.id=${id}
      and e.state in ('awaiting','new','preparing','ready','dispatched','completed','cancelled')
    order by e.created_at,e.id limit 60`;
}
export async function rateFood(slug:string,id:string,stars:number,feedback:string){
  const rows=await getSql()`update food_order o set rating=${stars},feedback=${feedback},updated_at=now()
    from food_shop s join settings_module m on m.organization_id=s.organization_id and m.module='food'
    where s.slug=${slug} and s.published and o.id=${id} and o.shop_id=s.id and o.organization_id=s.organization_id
      and o.state='completed' and o.source<>'ifood' and o.rating is null returning o.id`;
  if(!rows.length)throw new FoodError("A avaliação já foi enviada ou o pedido ainda não foi concluído.");
  return {ok:true};
}
export async function foodInsights(org:string,shop?:string){
  const sql=getSql();
  const [stats]=await sql<{shared:number;opened:number;ordered:number;paid:number;repeat:number;stars:number;reviews:number;recovered:number;costed:number;margin:number;discounts:number}[]>`
    with carts as (
      select c.id,c.opened_at,case when not c.reminder_failed then c.reminded_at end as reminded_at,c.shop_id from food_cart c where c.organization_id=${org} ${shop?sql`and c.shop_id=${shop}`:sql``}
        and c.created_at>=now()-interval '30 days'
    ), orders as (
      select o.*,c.id as share,c.reminded_at, o.payment_state='paid' and o.state<>'cancelled' as paid,
        row_number() over(partition by o.shop_id,o.buyer_phone order by o.created_at,o.id) as purchase
      from food_order o left join carts c on o.cart_id=c.id and c.shop_id=o.shop_id
      where o.organization_id=${org} ${shop?sql`and o.shop_id=${shop}`:sql``}
        and o.created_at>=now()-interval '30 days' and o.state not in ('awaiting','cancelled')
    )
    select (select count(*)::int from carts) shared,(select count(opened_at)::int from carts) opened,
      count(distinct share)::int ordered,count(distinct share) filter(where paid)::int paid,
      count(distinct (shop_id,buyer_phone)) filter(where purchase>1 and buyer_phone<>'')::int as repeat,
      coalesce(avg(rating),0)::float8 stars,count(rating)::int reviews,
      count(distinct share) filter(where paid and reminded_at<=created_at)::int recovered,
      count(cost) filter(where paid)::int as costed,
      coalesce(sum(total-delivery_fee-cost) filter(where paid and cost is not null),0)::float8 margin,
      coalesce(sum(discount) filter(where paid),0)::float8 discounts from orders`;
  return stats!;
}

export async function foodMetrics(org:string,shop?:string){
  const sql=getSql(),scope=shop?sql`and o.shop_id=${shop}`:sql``;
  const [summary,items,stats]=await Promise.all([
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
    foodInsights(org,shop),
  ]);
  return {summary:{...summary[0]!,...stats,shares:stats.shared,conversions:stats.paid},items};
}
