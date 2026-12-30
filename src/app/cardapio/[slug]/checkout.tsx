"use client";

import { useRef, useState, type FormEvent } from "react";
import { ArrowRight, Bike, Check, CreditCard, MapPin, QrCode, ReceiptText, Store, Utensils } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { MaskedInput } from "@/components/ui/masked-input";
import { foodKinds, foodPhone, FoodError, moneyFood, type Cart, type FoodLine, type Checkout } from "@/lib/food";
import { foodDate, readDetails, saveDetails, sendFood, type PublicShop, type SavedDetails } from "./portal";
import s from "./delivery.module.css";

type Quote={subtotal:number;fee:number;discount:number;earned:number;points:number;total:number;estimate:string};
type Review=Quote & {input:Checkout;remember:boolean;rememberAddress:boolean};
type Props={
  shop:PublicShop;cart:Cart;lines:FoodLine[];cartId?:string;table?:number;credit?:{id:string;value:number;apply:boolean};
  busy:boolean;setBusy:(busy:boolean)=>void;saved:SavedDetails;
};

export function CheckoutForm({shop,cart,lines,cartId,table,credit,busy,setBusy,saved}:Props) {
  const [method,setMethod]=useState<Checkout["fulfillment"]>(shop.open&&table?"table":shop.delivery?"delivery":shop.pickup?"pickup":"table");
  const [payment,setPayment]=useState<Checkout["payment"]>(shop.pix?"pix":"onsite");
  const [review,setReview]=useState<Review|null>(null);
  const [error,setError]=useState("");
  const [schedule,setSchedule]=useState(!shop.open);
  const [zip,setZip]=useState("");
  const [address,setAddress]=useState("");
  const request=useRef("");
  const paymentLabel=payment==="pix"?"Pix":payment==="card"?"Cartão online":method==="delivery"?"Na entrega":"No local";

  async function calculate(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy||review)return;
    const data=new FormData(event.currentTarget);
    const get=(name:string)=>String(data.get(name)??"").trim();
    const phone=foodPhone(get("phone"));
    if(!/^\d{10,11}$/.test(phone))return setError("Confira o WhatsApp com DDD.");
    if(payment!=="onsite"&&![11,14].includes(get("document").replace(/\D/g,"").length))
      return setError("Confira o CPF ou CNPJ para o pagamento.");
    setError("");
    setBusy(true);
    try {
      request.current ||= crypto.randomUUID();
      const input:Checkout={
        requestId:request.current,cart,prefill:cartId,buyer:get("buyer"),phone,fulfillment:method,payment,
        tableNumber:method==="table"?Number(get("tableNumber")):undefined,
        zip:get("zip")||undefined,address:get("address")||undefined,
        document:get("document")||undefined,note:get("note"),scheduledAt:get("scheduledAt"),
        credit:get("credit")||undefined,coupon:get("coupon").toUpperCase()||undefined,
      };
      const quote=await sendFood<Quote>(shop.slug,{op:"quote",checkout:input});
      setReview({...quote,input,remember:data.has("remember"),rememberAddress:data.has("rememberAddress")});
    } catch (failure) {
      setError(failure instanceof FoodError?failure.message:"Não foi possível revisar o pedido. Tente novamente.");
    } finally { setBusy(false); }
  }

  async function confirm(){
    if(busy||!review)return;
    setBusy(true);
    setError("");
    try {
      const {input,total,remember,rememberAddress}=review;
      const {id}=await sendFood<{id:string}>(shop.slug,{op:"checkout",checkout:input,expected:total});
      if(remember||rememberAddress) {
        const info=readDetails(shop.storageKey);
        if(remember)info.orders=[{id,at:Date.now(),total},...info.orders.filter(order=>order.id!==id)].slice(0,8);
        if(rememberAddress&&input.address&&input.zip)info.location={address:input.address,zip:input.zip};
        saveDetails(shop.storageKey,info);
      }
      window.location.replace("/cardapio/"+shop.slug+"/pedido/"+encodeURIComponent(id));
    } catch (failure) {
      setError(failure instanceof FoodError?failure.message:"Falha ao confirmar. Tente de novo aqui para consultar o mesmo pedido.");
      setBusy(false);
    }
  }

  const choices=[
    {value:"delivery",label:"Entrega",icon:Bike,enabled:!!shop.delivery},
    {value:"pickup",label:"Retirada",icon:Store,enabled:shop.pickup},
    {value:"table",label:"Mesa",icon:Utensils,enabled:!!shop.tables&&shop.open},
  ] as const;
  return <>
    <form onSubmit={calculate} onChange={()=>setError("")}>
      <fieldset className={s.stack} disabled={busy}>
        <div className={s.segment} role="group" aria-label="Como receber">
          {choices.map(({value,label,icon:Icon,enabled})=>enabled&&<button key={value} type="button" aria-pressed={method===value}
            onClick={()=>{setMethod(value);setError("");}}><Icon size={16} aria-hidden/>{label}</button>)}
        </div>
        {method==="delivery"&&<>
          {saved.location&&<button type="button" className={s.link} onClick={()=>{
            setZip(saved.location!.zip);
            setAddress(saved.location!.address);
            setError("");
          }}><MapPin size={16}/>Usar endereço salvo</button>}
          <label className={s.field}>CEP
            <input name="zip" inputMode="numeric" autoComplete="postal-code" placeholder="00000-000" required maxLength={9}
              pattern="[0-9]{5}-?[0-9]{3}" value={zip} onChange={e=>setZip(e.target.value)}/>
          </label>
          <label className={s.field}>Endereço com número
            <textarea name="address" autoComplete="street-address" required minLength={8} maxLength={330} rows={2}
              placeholder="Rua, número, bairro e complemento" value={address} onChange={e=>setAddress(e.target.value)}/>
          </label>
          <label className={s.check}><input type="checkbox" name="rememberAddress"/>Salvar endereço neste dispositivo</label>
          <small>A taxa será calculada pelo CEP na revisão.</small>
        </>}
        {method==="pickup"&&shop.pickupAddress&&<p className={s.callout}><MapPin size={17}/>{shop.pickupAddress}</p>}
        {method==="table"&&<label className={s.field}>Número da mesa
          <input type="number" name="tableNumber" step={1} min={1} max={shop.tables} required defaultValue={table} placeholder={"De 1 a "+shop.tables}/>
        </label>}
        {shop.scheduled&&method!=="table"&&<>
          {shop.open&&<label className={s.check}><input type="checkbox" checked={schedule} onChange={e=>setSchedule(e.target.checked)}/>Agendar outro horário</label>}
          {schedule&&<label className={s.field}>Data e hora desejadas
            <input type="datetime-local" name="scheduledAt" required/>
            <small>Nos próximos 14 dias, no horário da loja ({shop.timezone}).</small>
          </label>}
        </>}
        <h3 className={s.sectionTitle}>Seus dados</h3>
        <label className={s.field}>Nome<input name="buyer" autoComplete="name" required minLength={2} maxLength={100}/></label>
        <label className={s.field}>WhatsApp<MaskedInput name="phone" type="tel" autoComplete="tel-national" required maxLength={25} placeholder="(11) 99999-9999"/></label>
        <label className={s.field}>Observação do pedido<textarea name="note" rows={2} maxLength={400} placeholder="Opcional"/></label>
        <h3 className={s.sectionTitle}>Pagamento</h3>
        <label className={s.field}>Forma de pagamento
          <select value={payment} onChange={e=>setPayment(e.target.value as Checkout["payment"])}>
            {shop.pix&&<option value="pix">Pix antecipado</option>}
            {shop.card&&shop.pix&&<option value="card">Cartão online</option>}
            {shop.onsite&&<option value="onsite">{method==="delivery"?"Na entrega":method==="pickup"?"Na retirada":"Na mesa"}</option>}
          </select>
        </label>
        {payment!=="onsite"&&<label className={s.field}>CPF ou CNPJ para o pagamento
          <MaskedInput mask="document" name="document" autoComplete="off" required maxLength={18}/>
        </label>}
        <label className={s.field}>Cupom de desconto
          <input name="coupon" pattern="[a-zA-Z0-9_\-]{3,30}" minLength={3} maxLength={30} autoCapitalize="characters" autoComplete="off" placeholder="Opcional"/>
        </label>
        {(credit||((shop.cashback||shop.loyalty)&&!!saved.orders.length))?<label className={s.field}>Crédito de fidelidade
          <select name="credit" defaultValue={credit?.apply?credit.id:""}>
            <option value="">Não usar agora</option>
            {credit&&<option value={credit.id}>Pedido anterior · até {moneyFood(credit.value)}</option>}
            {saved.orders.filter(order=>order.id!==credit?.id).map(order=><option key={order.id} value={order.id}>{foodDate(new Date(order.at).toISOString(),shop.timezone)} · {moneyFood(order.total)}</option>)}
          </select>
          <small>Use o mesmo WhatsApp de um pedido pago e concluído. Conferimos o saldo na revisão.</small>
        </label>:null}
        <label className={s.check}><input name="remember" type="checkbox"/>Salvar o link privado do pedido neste dispositivo</label>
        {error&&!review&&<p role="alert" className={s.error}>{error}</p>}
        <button className={s.primary} type="submit" disabled={busy}>{busy?"Calculando…":"Revisar pedido"} <ArrowRight size={17}/></button>
      </fieldset>
    </form>
    {review&&<CrmDialog icon={ReceiptText} title="Revise seu pedido" busy={busy} onClose={()=>{setReview(null);setError("");}}
      footer={<div className={s.stack}>
        {error&&<p className={s.error} role="alert">{error}</p>}
        <button className={s.primary} disabled={busy} onClick={()=>void confirm()}>
          {payment==="pix"?<QrCode size={18}/>:payment==="card"?<CreditCard size={18}/>:<Check size={18}/>}
          {busy?"Confirmando…":payment==="pix"?"Confirmar e gerar Pix":payment==="card"?"Confirmar e pagar com cartão":"Confirmar pedido"}
          {" · "+moneyFood(review.total)}
        </button>
      </div>}>
      <div className={s.stack}>
        <div className={s.split}><strong>{foodKinds[method]} {review.input.tableNumber}</strong><strong>{paymentLabel}</strong></div>
        <p>{review.input.buyer} · {review.input.phone}</p>
        {(review.input.address||method==="pickup")&&<p>{review.input.address||shop.pickupAddress}</p>}
        <p className={s.callout}>Previsão em {foodDate(review.estimate,shop.timezone)}</p>
        <ul>{lines.map((line,index)=><li key={index} className={s.line}>
          <div className={s.info}><b>{line.qty} × {line.name}</b>
            <small>{[line.size,...line.extras,line.note].filter(Boolean).join(" · ")}</small>
          </div>
          <strong>{moneyFood(line.qty*line.cents)}</strong>
        </li>)}</ul>
        {review.input.note&&<p>{review.input.note}</p>}
        <div className={s.split}><span>Subtotal</span><span>{moneyFood(review.subtotal)}</span></div>
        {method==="delivery"&&<div className={s.split}><span>Entrega</span><span>{moneyFood(review.fee)}</span></div>}
        {review.discount>0&&<div className={s.split}><span>Desconto</span><span>− {moneyFood(review.discount)}</span></div>}
        <div className={s.total}><span>Total</span><span>{moneyFood(review.total)}</span></div>
        {(review.points>0||review.earned>0)&&<p className={s.reward}>Após a conclusão, você ganha {[review.earned>0&&moneyFood(review.earned)+" de volta",review.points>0&&review.points+" pontos"].filter(Boolean).join(" e ")}.</p>}
      </div>
    </CrmDialog>}
  </>;
}
