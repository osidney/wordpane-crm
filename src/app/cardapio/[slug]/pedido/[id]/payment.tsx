"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, CreditCard, ExternalLink, QrCode, Star } from "lucide-react";
import { FoodError } from "@/lib/food";
import { sendFood } from "../../portal";
import s from "../../delivery.module.css";

export function RefreshFoodOrder(){
  const router=useRouter();
  useEffect(()=>{
    const timer=setInterval(()=>{
      if(!document.hidden)router.refresh();
    },10000);
    return ()=>clearInterval(timer);
  },[router]);
  return null;
}

type PaymentData={url?:string;qr?:string;payload?:string};

export function FoodPayment({slug,id,method}:{slug:string;id:string;method:"pix"|"card"}){
  const [data,setData]=useState<PaymentData>();
  const [error,setError]=useState("");
  const [copied,setCopied]=useState(false);
  const requested=useRef(false);
  const router=useRouter();
  const load=useCallback(async ()=>{
    setError("");
    try {
      const result=await sendFood<PaymentData>(slug,{op:method,id});
      if(result.url&&new URL(result.url).protocol!=="https:") throw new FoodError("Link de pagamento indisponível.");
      setData(result);
      if(!result.qr&&!result.url)router.refresh();
    } catch(failure) {
      setError(failure instanceof FoodError?failure.message:"O pagamento está indisponível. Consulte novamente em instantes.");
    }
  },[slug,id,method,router]);

  useEffect(()=>{
    if(requested.current)return;
    requested.current=true;
    void load();
  },[load]);

  async function copy(payload:string){
    try {
      await navigator.clipboard.writeText(payload);
      setError("");
      setCopied(true);
    } catch {setError("Selecione o texto do campo para copiar o código Pix.");}
  }
  return <section className={s.box} aria-live="polite">
    <header className={s.heading}>
      <span className={s.icon}>{method==="pix"?<QrCode size={19}/>:<CreditCard size={19}/>}</span>
      <h2>{method==="pix"?"Pagamento via Pix":"Pagamento com cartão"}</h2>
    </header>
    <div className={s.pad}>
      {data?.qr&&data.payload?<div className={s.stack}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className={s.qr} src={"data:image/png;base64,"+data.qr} width={190} height={190} alt="QR Code do Pix"/>
        <label className={s.field}>Pix copia e cola<input readOnly value={data.payload} onFocus={e=>e.currentTarget.select()}/></label>
        <button className={s.primary} onClick={()=>void copy(data.payload!)}><Copy size={17}/>{copied?"Código copiado":"Copiar código Pix"}</button>
      </div>:data?.url?<a className={s.primary} href={data.url} target="_blank" rel="noopener noreferrer">
        Pagar com cartão <ExternalLink size={17}/>
      </a>:!error&&<p role="status">{data?"Conferindo o pagamento…":"Preparando pagamento…"}</p>}
      {error&&<p role="alert" className={s.error}>{error}</p>}
      {error&&!data&&<button className={s.primary} onClick={()=>void load()}>Consultar pagamento</button>}
      <small>Assim que o pagamento for confirmado, o andamento será atualizado aqui.</small>
    </div>
  </section>;
}

export function FoodRating({slug,id}:{slug:string;id:string}){
  const [stars,setStars]=useState(0);
  const [error,setError]=useState("");
  const [done,setDone]=useState(false);
  const [busy,setBusy]=useState(false);
  if(done)return <p className={s.reward} role="status">Obrigado pela avaliação!</p>;
  return <form className={s.stack} onSubmit={async event=>{
    event.preventDefault();
    if(busy||!stars)return;
    setBusy(true);
    setError("");
    try {
      const feedback=String(new FormData(event.currentTarget).get("feedback")??"").trim();
      await sendFood(slug,{op:"rating",stars,feedback,id});
      setDone(true);
    } catch (failure) {
      setError(failure instanceof FoodError?failure.message:"Não foi possível registrar a avaliação.");
    } finally {setBusy(false);}
  }}>
    <fieldset className={s.stars}>
      <legend>Como foi seu pedido?</legend>
      {[1,2,3,4,5].map(value=><button type="button" key={value} onClick={()=>setStars(value)} disabled={busy}
        aria-label={value+(value===1?" estrela":" estrelas")} aria-pressed={stars===value}>
        <Star fill={value<=stars?"currentColor":"none"} size={22} aria-hidden/>
      </button>)}
    </fieldset>
    <label className={s.field}>Comentário opcional
      <textarea rows={2} maxLength={600} name="feedback" placeholder="Conte à loja como foi a experiência"/>
    </label>
    {error&&<p role="alert" className={s.error}>{error}</p>}
    <button className={s.primary} disabled={!stars||busy}>{busy?"Enviando…":"Enviar avaliação"}</button>
  </form>;
}
