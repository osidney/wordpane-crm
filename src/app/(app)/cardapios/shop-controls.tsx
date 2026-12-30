"use client";

import { useEffect, useState } from "react";
import { Copy, Download } from "lucide-react";
import { Button,buttonVariants } from "@/components/ui/button";
import { ScheduleLabel, scheduleInputClass as field } from "@/components/vertical-scheduling/fields";

export function CouponValue(){
  const [kind,setKind]=useState("percent");
  return <>
    <ScheduleLabel title="Benefício">
      <select name="kind" className={field} value={kind} onChange={e=>setKind(e.target.value)}>
        <option value="percent">Desconto percentual</option>
        <option value="fixed">Desconto em reais</option>
        <option value="delivery">Entrega grátis</option>
      </select>
    </ScheduleLabel>
    {kind!=="delivery"&&<ScheduleLabel title={kind==="percent"?"Percentual (%)":"Desconto (R$)"}>
      {kind==="percent"?<input key="percent" type="number" min="1" max="100" name="value" required className={field} placeholder="10"/>:
        <input key="fixed" name="value" required inputMode="decimal" className={field} placeholder="5,00"/>}
    </ScheduleLabel>}
  </>;
}

export function ShopQR({url,tables,slug}:{url:string;tables:number;slug:string}){
  const [table,setTable]=useState("");
  const [qr,setQr]=useState<{link:string;data:string}>();
  const [feedback,setFeedback]=useState("");
  const link=url+(table?"?mesa="+table:"");
  useEffect(()=>{
    let current=true;
    import("qrcode").then(({default:code})=>code.toDataURL(link,{width:720,margin:4,errorCorrectionLevel:"M"}))
      .then(data=>{if(current)setQr({link,data});})
      .catch(()=>{if(current)setFeedback("Não foi possível gerar a imagem. Copie o endereço do cardápio.");});
    return ()=>{ current=false; };
  },[link]);
  return <div className="grid items-center gap-4 md:grid-cols-[auto_minmax(0,1fr)]">
    {qr?.link===link&&
      // eslint-disable-next-line @next/next/no-img-element
      <img className="rounded-xl border" src={qr.data} width={160} height={160} alt={"Código QR do cardápio"+(table?" da mesa "+table:"")}/>}
    <div className="grid min-w-0 gap-3">
      {tables>0&&<ScheduleLabel title="Destino do código">
        <select className={field} value={table} onChange={e=>{setFeedback("");setTable(e.target.value);}}>
          <option value="">Cardápio geral</option>
          {Array.from({length:tables},(_,i)=><option key={i} value={i+1}>Mesa {i+1}</option>)}
        </select>
      </ScheduleLabel>}
      <a className="text-sm text-brand-text underline [overflow-wrap:anywhere]" href={link} target="_blank" rel="noopener noreferrer">{link}</a>
      <div className="flex flex-wrap items-center gap-2">
        {qr?.link===link&&<a download={slug+(table?"-mesa-"+table:"")+".png"} href={qr.data} className={buttonVariants({variant:"outline",size:"sm"})}><Download size={14}/>Baixar QR</a>}
        <Button variant="outline" size="sm" onClick={async()=>{
          try{await navigator.clipboard.writeText(link);setFeedback("Link copiado.");}catch{setFeedback("Selecione e copie o endereço acima.");}
        }}><Copy size={14}/>Copiar link</Button>
      </div>
      {feedback&&<span role="status" className="text-xs text-text-2">{feedback}</span>}
    </div>
  </div>;
}
