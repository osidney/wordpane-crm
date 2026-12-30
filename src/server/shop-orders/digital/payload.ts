import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { DigitalShopProvider, ShopOrder } from "@/lib/shop-orders";
import { normalizeLookupCode } from "@/lib/contact-lookup";
import { normalizeShopPhone } from "../providers";

type Json = Record<string,unknown>;
export type Buyer = {phone:string|null;email:string|null;document:string|null};
export type DigitalEvent = {
  key:string; timestamp:string; sourceTime:boolean; historical?:boolean; buyer:Buyer;
  orderTimestamp?:string; subscriptionAlias?:string;
  order:Omit<ShopOrder,"phone"|"updatedAt">|null;
  access:string|null; subscriptionId:string|null; subscription:string|null; subscriptionSnapshot:boolean; renewal:string|null;
};
const object=(value:unknown):Json=>value&&typeof value==="object"&&!Array.isArray(value)?value as Json:{};
const text=(value:unknown)=>typeof value==="string"||typeof value==="number"?String(value).trim().slice(0,500)||null:null;
const code=(v:unknown)=>{const s=text(v);return s&&/^[\w.:-]{1,160}$/.test(s)?s:null;};
const get=(values:Readonly<Record<string,string>>,key:unknown)=>typeof key==="string"&&Object.hasOwn(values,key)?values[key]!:null;

export function digitalEmail(v:unknown) {
  const value=text(v)?.toLowerCase();
  return value&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)?value:null;
}
export function digitalDocument(v:unknown) {
  const input=text(v);
  if (!input || !/^[A-Za-z\d./ -]+$/.test(input)) return null;
  const value=normalizeLookupCode("cnpj",input);
  return (/^\d{11}$/.test(value)||/^[A-Z0-9]{12}\d{2}$/.test(value))&&!/^(.)\1+$/.test(value)?value:null;
}
function phone(number:unknown,area?:unknown) {
  const value=text(number), ddd=text(area);
  return normalizeShopPhone(value&&ddd&&value.replace(/\D/g,"").length<=9?ddd+value:value);
}

function time(v:unknown) {
  const input=text(v);
  if(!input) return null;
  const normalized=/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d(?:\.\d+)?$/.test(input)?input.replace(" ","T")+"-03:00":input;
  const date=/^\d{10,13}$/.test(normalized)?new Date(Number(normalized)*(normalized.length===10?1000:1)):new Date(normalized);
  return Number.isFinite(date.getTime())?date.toISOString():null;
}
function equal(one:string|null,two:string) {
  if (!one) return false;
  const a=Buffer.from(one), b=Buffer.from(two);
  return a.length===b.length&&timingSafeEqual(a,b);
}
export function authenticateDigitalWebhook(provider:DigitalShopProvider,secret:string,request:Request,raw:Buffer,payload:Json,now=Date.now()) {
  if(!secret) return false;
  switch(provider) {
    case "hotmart": return equal(request.headers.get("x-hotmart-hottok"),secret);
    case "greenn": return equal(request.headers.get("x-webhook-token"),secret);
    case "monetizze": return equal(text(payload.chave_unica),secret);
    case "perfectpay": return equal(text(payload.token),secret);
    case "eduzz": return equal(request.headers.get("x-signature")?.replace(/^sha256=/,"").toLowerCase()??null,createHmac("sha256",secret).update(raw).digest("hex"));
    case "kiwify": return equal(new URL(request.url).searchParams.get("signature")?.toLowerCase()??null,createHmac("sha1",secret).update(raw).digest("hex"));
    case "cakto": {
      const timestamp=request.headers.get("x-cakto-timestamp");
      if(!timestamp||!/^\d{10,13}$/.test(timestamp)||Math.abs(now-Number(timestamp)*(timestamp.length===10?1000:1))>300000) return false;
      return equal(request.headers.get("x-cakto-signature")?.replace(/^sha256=/,"").toLowerCase()??null,
        createHmac("sha256",secret).update(timestamp+".").update(raw).digest("hex"));
    }
  }
}

const paid="Pago", refunded="Reembolsado", canceled="Cancelado", pending="Pendente", disputed="Em contestação", failed="Recusado";
const purchases:Readonly<Record<string,string>>={
  purchase_approved:paid,purchase_complete:paid,purchase_billet_printed:pending,purchase_delayed:pending,
  purchase_canceled:canceled,purchase_cancelled:canceled,purchase_refunded:refunded,purchase_protest:disputed,
  purchase_chargeback:disputed,purchase_partially_refunded:"Parcialmente reembolsado",purchase_expired:"Expirado",purchase_refused:failed,pix_gerado:pending,
  boleto_gerado:pending,picpay_gerado:pending,pix_expirado:"Expirado",refund:refunded,chargeback:disputed,
  order_approved:paid,order_paid:paid,order_refunded:refunded,order_canceled:canceled,order_cancelled:canceled,
  order_rejected:failed,order_chargeback:disputed,billet_created:pending,pix_created:pending,
  "myeduzz.invoice_paid":paid,"myeduzz.invoice_open":pending,"myeduzz.invoice_scheduled":pending,
  "myeduzz.invoice_canceled":canceled,"myeduzz.invoice_cancelled":canceled,"myeduzz.invoice_refunded":refunded,
  "myeduzz.invoice_chargeback":disputed,"myeduzz.invoice_waiting_payment":pending,
};
const knownPayments={
  paid,approved:paid,complete:paid,completed:paid,refunded,refund:refunded,chargeback:disputed,charged_back:disputed,
  canceled,cancelled:canceled,pending,waiting_payment:pending,waiting:pending,refused:failed,rejected:failed,
  expired:"Expirado",in_process:"Em análise",in_review:"Em análise",
};
const subscriptions={
  active:"Ativa",activated:"Ativa",subscription_activated:"Ativa",subscription_renewed:"Ativa",subscription_resumed:"Ativa",
  subscription_reactivated:"Ativa",subscription_cancellation:"Cancelada",subscription_canceled:"Cancelada",
  subscription_cancelled:"Cancelada",canceled:"Cancelada",cancelled:"Cancelada",
  subscription_late:"Em atraso",subscription_renewal_refused:"Renovação recusada",overdue:"Em atraso",
  uptodate:"Ativa",free:"Ativa",awaitingpayment:"Aguardando pagamento",late:"Em atraso",defaulter:"Em atraso",
  suspended:"Suspensa",trial:"Em teste",finished:"Encerrada",inactive:"Inativa",expired:"Expirada",subscription_expired:"Expirada",
};
const greennPayments={paid,refused:failed,refunded,chargedback:disputed,waiting_payment:pending,unpaid:"Não pago"};
const greennContracts={paid:"Ativa",trialing:"Em teste",pending_payment:"Aguardando pagamento",unpaid:"Em atraso",canceled:"Cancelada",ended:"Encerrada"};
const accessLabels={granted:"Liberado",active:"Liberado",revoked:"Revogado",blocked:"Bloqueado",pending:"Pendente"};
const perfectStatuses:Readonly<Record<string,string>>={"1":pending,"2":paid,"3":"Em análise","4":"Em mediação","5":failed,"6":canceled,"7":refunded,"8":"Autorizado","9":disputed,"10":paid,"13":"Expirado","16":"Em análise"};
const monetizzeStatuses:Readonly<Record<string,string>>={"1":pending,"2":paid,"3":canceled,"4":refunded,"5":"Bloqueado","6":paid};
const monetizzeSubscriptions:Readonly<Record<string,string>>={"101":"Ativa","102":"Em atraso","103":"Cancelada","104":"Aguardando pagamento"};

export function decodeDigitalEvent(provider:DigitalShopProvider,payload:Json,raw:Buffer,now=new Date()):DigitalEvent|null {
  const data=object(payload.data);
  let multipleItems: {name:string;quantity:number}[]=[];
  let orderTimestamp:string|undefined,subscriptionAlias:string|undefined,contractStatus:string|null=null;
  let orderId:unknown, number:unknown, bought:unknown, occurred:unknown, eventKey:unknown;
  let product:unknown, total:unknown, currency:unknown, quantity:unknown, payment:string|null=null;
  let buyer:Json={}, buyerPhone:unknown, area:unknown, document:unknown, sub:Json={}, subId:unknown, access:unknown;
  let event=text(payload.event??payload.webhook_event_type)?.toLowerCase()??"";
  switch(provider) {
    case "hotmart": {
      const purchase=object(data.purchase), price=object(purchase.price);
      buyer=object(data.buyer); sub=object(data.subscription); subId=object(sub.subscriber).code??object(data.subscriber).code??data.subscriber_code;
      orderId=purchase.transaction; product=object(data.product).name; total=price.value; currency=price.currency_value;
      bought=purchase.order_date; occurred=payload.creation_date; eventKey=payload.id;
      buyerPhone=buyer.checkout_phone; area=buyer.checkout_phone_code; document=buyer.document;
      payment=get(purchases,event); access=data.access_status;
      break;
    }
    case "kiwify": {
      buyer=object(payload.Customer); sub=object(payload.Subscription);
      orderId=payload.order_id; number=payload.order_ref; product=object(payload.Product).product_name;
      const commissions=object(payload.Commissions);
      const cents=text(commissions.charge_amount);
      total=cents!==null?Number(cents)/100:undefined; currency=commissions.currency;
      bought=payload.created_at; occurred=payload.updated_at; subId=payload.subscription_id??sub.id;
      buyerPhone=buyer.mobile; document=buyer.CPF??buyer.cpf??buyer.cnpj;
      if (!["checkout_abandoned","abandoned_cart","cart_abandoned"].includes(event))
        payment=get(purchases,event)??(!event.startsWith("subscription_")?get(knownPayments,text(payload.order_status)?.toLowerCase()):null);
      access=payload.access_status;
      break;
    }
    case "eduzz": {
      buyer=object(data.buyer); sub=object(data.contract); subId=sub.id;
      orderId=data.id; product=object(data.product).name??object(data.offer).name;
      if(Array.isArray(data.items)) multipleItems=data.items.slice(0,100).flatMap(item=>{
        const name=text(object(item).name);
        return name?[{name,quantity:1}]:[];
      });
      const price=object(data.price);
      total=price.value??data.totalValue??data.total; currency=price.currency??data.currency;
      bought=data.createdAt; occurred=payload.sentDate; eventKey=payload.id;
      buyerPhone=buyer.cellphone??buyer.phone; document=buyer.document;
      if(event.startsWith("myeduzz.invoice_")) payment=get(purchases,event)??get(knownPayments,text(data.status)?.toLowerCase());
      else orderId=null;
      access=data.accessStatus;
      break;
    }
    case "monetizze": {
      const sale=object(payload.venda);
      buyer=object(payload.comprador); sub=object(payload.assinatura); subId=payload.codigo_assinatura??sub.codigo;
      orderId=payload.codigo_venda??sale.codigo; product=object(payload.produto).nome??object(object(payload.produtos)["0"]).nome;
      total=sale.valor??sale.valor_total; currency=sale.moeda??"BRL";
      bought=sale.data_inicio??sale.data; occurred=payload.data; eventKey=payload.id;
      buyerPhone=buyer.telefone??buyer.celular; document=buyer.cnpj_cpf??buyer.documento??buyer.cpf_cnpj??buyer.cpf;
      payment=get(monetizzeStatuses,text(payload.postback_evento));
      event=text(payload.postback_evento)??"";
      if(event==="101") payment=paid;
      if(event==="104") payment=pending;
      break;
    }
    case "cakto": {
      buyer=object(data.customer); sub=object(data.subscription); subId=sub.id??data.subscriptionId;
      orderId=data.id; number=data.refId; product=object(data.product).name; total=data.amount??data.totalAmount;
      bought=data.createdAt; occurred=payload.timestamp??data.updatedAt; currency=data.currency??"BRL";
      buyerPhone=buyer.phone; document=buyer.docNumber??buyer.document; payment=event==="subscription_renewed"?paid:get(purchases,event);
      access=data.access_status;
      break;
    }
    case "greenn": {
      const isSale=event==="saleupdated"&&payload.type==="sale";
      const isContract=event==="contractupdated"&&payload.type==="contract";
      if(!isSale&&!isContract) return null;
      const sale=object(isSale?payload.sale:payload.currentSale);
      const contract=object(payload.contract);
      buyer=object(payload.client); buyerPhone=buyer.cellphone; document=buyer.document??buyer.cpf_cnpj;
      subId=(isSale?payload.client_has_contract_id:contract.id)??sale.subscription_id;
      const alias=code(sale.subscription_id);
      if(alias&&alias!==code(subId)) subscriptionAlias=alias;
      product=object(payload.product).name; total=sale.total??sale.amount;
      const currencyId=text(payload.currency_id??sale.base_currency_id);
      currency=payload.currency??(!currencyId||currencyId==="1"?"BRL":null);
      orderId=sale.id; bought=sale.created_at;
      payment=get(greennPayments,text(isSale?(payload.currentStatus??sale.status):sale.status)?.toLowerCase());
      occurred=isContract?contract.updated_at??sale.updated_at:sale.updated_at??sale.paid_at;
      orderTimestamp=isContract?time(sale.updated_at??sale.paid_at)??undefined:undefined;
      contractStatus=isContract?get(greennContracts,text(payload.currentStatus??contract.status)?.toLowerCase()):null;
      // A alteração do contrato pode repetir a última cobrança sem ser uma nova confirmação de pagamento.
      if(isContract&&(["Cancelada","Encerrada","Em teste"].includes(contractStatus??"")||!orderTimestamp)) payment=null;
      break;
    }
    case "perfectpay": {
      buyer=object(payload.customer); sub=object(payload.subscription); subId=sub.code??sub.id;
      orderId=payload.code; product=object(payload.product).name; quantity=payload.quantity;
      total=payload.sale_amount; currency=payload.currency_enum===1||payload.currency_enum==="1"?"BRL":null;
      bought=payload.date_created; occurred=payload.date_updated??(text(payload.sale_status_enum)==="2"?payload.date_approved:null);
      buyerPhone=buyer.phone_number; area=buyer.phone_area_code; document=buyer.identification_number;
      payment=get(perfectStatuses,text(payload.sale_status_enum));
      break;
    }
  }
  const subscriptionId=code(subId);
  const subscriptionEvent=contractStatus??get(subscriptions,event)??get(monetizzeSubscriptions,event);
  const subscriptionSnapshot=!subscriptionEvent&&!event.startsWith("myeduzz.contract_");
  const subscription=subscriptionId?(subscriptionEvent??get(subscriptions,text(sub.status)?.toLowerCase())):null;
  const accessStatus=get(accessLabels,text(access)?.toLowerCase());
  const externalId=code(orderId);
  if (!(externalId&&(payment||accessStatus)) && !(subscriptionId&&subscription)) return null;
  const eventTime=time(occurred), amount=text(total);
  const value=amount===null?null:Number(amount.replace(",","."));
  const productId=provider==="hotmart"?code(object(data.product).ucode):null;
  const offerId=productId?code(object(object(data.purchase).offer).code):null;
  const name=text(product); const units=Number(quantity??1); const safeUnits=Number.isInteger(units)&&units>0&&units<=10000?units:1;
  const currencyCode=text(currency)?.toUpperCase();
  return {
    key:code(eventKey)??createHash("sha256").update(raw).digest("hex"),timestamp:eventTime??now.toISOString(),sourceTime:!!eventTime,orderTimestamp,subscriptionAlias,
    buyer:{phone:phone(buyerPhone,area),email:digitalEmail(buyer.email),document:digitalDocument(document)},
    order:externalId&&(payment||accessStatus)?{
      externalId,number:code(number)??externalId,placedAt:time(bought),status:null,payment,shipping:null,
      amount:value!==null&&Number.isFinite(value)&&value>=0?value:null,currency:currencyCode&&/^[A-Z]{3}$/.test(currencyCode)?currencyCode:null,
      items:multipleItems.length?multipleItems:name?[{name,quantity:safeUnits,...(productId?{productId}:{}),...(offerId?{catalogId:productId+":"+offerId}:{})}]:[],tracking:[],url:null,
    }:null,access:accessStatus,subscriptionId,subscription,subscriptionSnapshot,renewal:time(sub.next_payment??sub.next_charge_date??sub.nextChargeDate??object(sub.recurrence).nextDue),
  };
}
