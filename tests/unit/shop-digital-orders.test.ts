import {createHmac} from "node:crypto";
import {describe,expect,it} from "vitest";
import {authenticateDigitalWebhook,decodeDigitalEvent,digitalDocument} from "@/server/shop-orders/digital/payload";
import {normalizeHotmartHistory} from "@/server/shop-orders/digital/hotmart-history";
import type {DigitalShopProvider} from "@/lib/shop-orders";

const at=new Date("2026-12-07T12:30:00Z");
const secret="segredo-ficticio";
const base="https://crm.example.test/webhook";
const buyer={checkout_phone:"999990001",checkout_phone_code:"11",email:"CLIENTE@EXAMPLE.TEST",document:"123.456.789-09"};
const cases:Record<DigitalShopProvider,Record<string,unknown>>={
  hotmart:{id:"hot-event",creation_date:at.getTime(),event:"PURCHASE_APPROVED",data:{
    buyer,product:{name:"Curso QA"},purchase:{transaction:"HP01",price:{value:89.9,currency_value:"BRL"}},
  }},
  kiwify:{webhook_event_type:"order_approved",order_ref:"KW01",order_id:"kiwi-order",Product:{product_name:"Curso QA"},
    Customer:{mobile:"+55 11 99999-0001",email:buyer.email,CPF:buyer.document},Commissions:{charge_amount:8990,currency:"BRL"}},
  eduzz:{id:"ed-event",sentDate:at.toISOString(),event:"myeduzz.invoice_paid",data:{id:"ED01",status:"paid",
    buyer:{cellphone:"5511999990001",email:buyer.email,document:buyer.document},items:[{name:"Curso QA"}],price:{value:89.9,currency:"BRL"}}},
  monetizze:{id:"mo-event",data:"2026-12-07 09:30:00",chave_unica:secret,postback_evento:"2",codigo_venda:"MO01",
    venda:{valor:"89.90"},produto:{nome:"Curso QA"},comprador:{celular:"11999990001",email:buyer.email,cnpj_cpf:buyer.document}},
  cakto:{event:"purchase_approved",data:{id:"CA01",amount:89.9,product:{name:"Curso QA"},
    customer:{phone:"5511999990001",email:buyer.email,docNumber:buyer.document}}},
  greenn:{type:"sale",event:"saleUpdated",currentStatus:"paid",currency:"BRL",
    sale:{id:7091,total:89.9,updated_at:at.toISOString(),subscription_id:"sub_96"},client_has_contract_id:201,
    client:{cellphone:"11999990001",email:buyer.email,cpf_cnpj:buyer.document},product:{name:"Curso QA"}},
  perfectpay:{code:"PP01",token:secret,sale_status_enum:2,sale_amount:89.9,currency_enum:1,quantity:1,product:{name:"Curso QA"},
    customer:{phone_area_code:"11",phone_number:"999990001",email:buyer.email,identification_number:buyer.document}},
};

function signed(provider:DigitalShopProvider,raw:Buffer) {
  const stamp=String(at.getTime()/1000);
  const headers=new Headers();
  let address=base;
  if(provider==="greenn") headers.set("X-Webhook-Token",secret);
  if(provider==="hotmart") headers.set("X-HOTMART-HOTTOK",secret);
  if(provider==="kiwify") address+="?signature="+createHmac("sha1",secret).update(raw).digest("hex");
  if(provider==="eduzz") headers.set("x-signature",createHmac("sha256",secret).update(raw).digest("hex"));
  if(provider==="cakto") {
    headers.set("X-Cakto-Timestamp",stamp);
    headers.set("X-Cakto-Signature",createHmac("sha256",secret).update(stamp+".").update(raw).digest("hex"));
  }
  return new Request(address,{headers});
}

describe("compras digitais",()=>{
  it.each(Object.entries(cases))("autentica e normaliza compra %s",(name,payload)=>{
    const provider=name as DigitalShopProvider;
    const body=Buffer.from(JSON.stringify(payload));
    const request=signed(provider,body);
    expect(authenticateDigitalWebhook(provider,secret,request,body,payload,at.getTime())).toBe(true);
    expect(authenticateDigitalWebhook(provider,"segredo-invalido",request,body,payload,at.getTime())).toBe(false);
    const event=decodeDigitalEvent(provider,payload,body,at);
    expect(event).toMatchObject({buyer:{phone:"5511999990001",email:"cliente@example.test",document:"12345678909"},
      order:{payment:"Pago",amount:89.9,currency:"BRL",items:[{name:"Curso QA",quantity:1}]},access:null});
    expect(event?.order).not.toHaveProperty("buyer");
  });

  it("deduz a situação da assinatura sem atribuir reembolso à compra",()=>{
    const event={id:"sub-event",postback_evento:103,assinatura:{codigo:"SUB-1"},venda:{codigo:"MO01"}};
    expect(decodeDigitalEvent("monetizze",event,Buffer.from(JSON.stringify(event)),at))
      .toMatchObject({order:null,subscription:"Cancelada",subscriptionId:"SUB-1"});
  });

  it("descarta carrinho abandonado, documento mascarado e assinatura expirada",()=>{
    const event={...cases.kiwify,webhook_event_type:"abandoned_cart",order_status:"paid"};
    expect(decodeDigitalEvent("kiwify",event,Buffer.from(JSON.stringify(event)),at)).toBeNull();
    expect(digitalDocument("***456789**")).toBeNull();
    const body=Buffer.from(JSON.stringify(cases.cakto));
    expect(authenticateDigitalWebhook("cakto",secret,signed("cakto",body),body,cases.cakto,at.getTime()+360000)).toBe(false);
  });

  it("confere a assinatura contra o corpo cru sem aceitar alterações",()=>{
    const body=Buffer.from(JSON.stringify(cases.eduzz));
    expect(authenticateDigitalWebhook("eduzz",secret,signed("eduzz",body),Buffer.concat([body,Buffer.from(" ")]),cases.eduzz)).toBe(false);
  });

  it("separa contrato Greenn e cobrança e permite reconciliar identificadores",()=>{
    const event={type:"contract",event:"contractUpdated",currentStatus:"canceled",contract:{id:201,updated_at:at.toISOString()},
      currentSale:{id:7091,subscription_id:"sub_96",status:"paid",updated_at:"2026-11-30T15:00:00Z"}};
    expect(decodeDigitalEvent("greenn",event,Buffer.from(JSON.stringify(event)),at)).toMatchObject({
      subscriptionId:"201",subscriptionAlias:"sub_96",subscription:"Cancelada",order:null,
    });
    const renewed={...event,currentStatus:"paid"};
    expect(decodeDigitalEvent("greenn",renewed,Buffer.from(JSON.stringify(renewed)),at)).toMatchObject({
      timestamp:at.toISOString(),orderTimestamp:"2026-11-30T15:00:00.000Z",subscription:"Ativa",order:{payment:"Pago"},
    });
  });

  it("descarta abandono de checkout da Greenn",()=>{
    const lead={type:"lead",event:"checkoutAbandoned",client:{cellphone:"11999990001"}};
    expect(decodeDigitalEvent("greenn",lead,Buffer.from(JSON.stringify(lead)),at)).toBeNull();
  });

  it("normaliza uma compra histórica agindo sobre o mesmo código",()=>{
    const event=normalizeHotmartHistory({buyer:{email:buyer.email},product:{name:"Curso QA"},purchase:{
      transaction:"HP01",status:"REFUNDED",total_value:{value:89.9,currency_code:"BRL"},
    }});
    expect(event).toMatchObject({historical:true,order:{externalId:"HP01",payment:"Reembolsado",currency:"BRL"}});
  });
});
