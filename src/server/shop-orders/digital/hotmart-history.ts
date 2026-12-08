import { createHash } from "node:crypto";
import { shopJson, ShopSyncError } from "../http";
import { decodeDigitalEvent, type DigitalEvent } from "./payload";

const paymentEvents:Record<string,string>={
  APPROVED:"PURCHASE_APPROVED",COMPLETE:"PURCHASE_COMPLETE",WAITING_PAYMENT:"PURCHASE_BILLET_PRINTED",
  CANCELLED:"PURCHASE_CANCELED",REFUNDED:"PURCHASE_REFUNDED",CHARGEBACK:"PURCHASE_CHARGEBACK",
  EXPIRED:"PURCHASE_EXPIRED",PARTIALLY_REFUNDED:"PURCHASE_PARTIALLY_REFUNDED",
};

type Sale = {buyer?:{email?:string};product?:{name?:string};purchase?:{
  transaction?:string; status?:string; order_date?:number; approved_date?:number;
  price?:{value?:number;currency_code?:string;currency_value?:string};
  total_value?:{value?:number;currency_code?:string;currency_value?:string};
}};

export function normalizeHotmartHistory(sale:Sale):DigitalEvent|null {
  const purchase=sale.purchase;
  const status=purchase?.status;
  const event=status&&Object.hasOwn(paymentEvents,status)?paymentEvents[status]:null;
  if(!purchase?.transaction || !event) return null;
  const price=purchase.total_value??purchase.price;
  const payload={
    event,
    creation_date:purchase.approved_date??purchase.order_date,
    data:{
      buyer:{email:sale.buyer?.email},product:{name:sale.product?.name},
      purchase:{transaction:purchase.transaction,order_date:purchase.order_date,
        price:{value:price?.value,currency_value:price?.currency_code??price?.currency_value}},
    },
  };
  const raw=Buffer.from(JSON.stringify(payload));
  const decoded=decodeDigitalEvent("hotmart",payload,raw);
  return decoded?{...decoded,timestamp:new Date().toISOString(),key:"history-"+createHash("sha256").update(raw).digest("hex"),historical:true}:null;
}

export async function* hotmartHistory(token:string,start:string,end:string):AsyncGenerator<DigitalEvent[]> {
  let cursor:string|undefined;
  for(let page=0;page<20;page++) {
    const url=new URL("https://developers.hotmart.com/payments/api/v1/sales/history");
    url.searchParams.set("start_date",String(Date.parse(start+"T00:00:00-03:00")));
    url.searchParams.set("end_date",String(Date.parse(end+"T23:59:59.999-03:00")));
    url.searchParams.set("max_results","50");
    if(cursor) url.searchParams.set("page_token",cursor);
    const data=await shopJson(url,{Authorization:"Bearer "+token}) as {items?:Sale[];page_info?:{next_page_token?:string}};
    if(!Array.isArray(data?.items)) throw new ShopSyncError("A Hotmart não retornou o histórico de compras.");
    yield data.items.flatMap(item=>{const event=item&&normalizeHotmartHistory(item);return event?[event]:[];});
    const next=data.page_info?.next_page_token;
    if(!next) return;
    if(cursor===next) break;
    cursor=next;
  }
  throw new ShopSyncError("Parte do histórico foi importada. Escolha um período menor para concluir.");
}
