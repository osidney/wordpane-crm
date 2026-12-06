"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export function RefreshFoodOrder(){
  const router=useRouter();
  useEffect(()=>{const timer=setInterval(()=>router.refresh(),10000);return ()=>clearInterval(timer);},[router]);
  return null;
}
export function FoodPix({slug,id}:{slug:string;id:string}){
  const [pix,setPix]=useState<{qr:string;payload:string}|null>(null);
  const [error,setError]=useState(""),[pending,setPending]=useState(false),[copied,setCopied]=useState(false);
  const router=useRouter();
  async function load(){
    setPending(true);setError("");
    try{
      const response=await fetch("/api/cardapio/"+slug,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({op:"pix",id})});
      const data=await response.json();
      if(!response.ok)throw Error(data.error);
      if(data.qr&&data.payload)setPix(data);
      router.refresh();
    }catch(failure){setError(failure instanceof Error?failure.message:"Pix indisponível.");}
    finally{setPending(false);}
  }
  const button="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground";
  return <section className="space-y-3 rounded-2xl border bg-card p-4"><h2 className="font-bold">Pagamento via Pix</h2>
    {pix?<>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={"data:image/png;base64,"+pix.qr} width={180} height={180} alt="QR Code Pix" className="rounded-lg bg-white p-2"/>
      <label className="grid gap-1 text-sm">Pix copia e cola<input readOnly value={pix.payload} className="w-full rounded-xl border bg-background p-3"/></label>
      <button className={button} onClick={()=>void navigator.clipboard.writeText(pix.payload).then(()=>setCopied(true)).catch(()=>setError("Selecione e copie o código Pix."))}>{copied?"Copiado":"Copiar código Pix"}</button>
    </>:<button className={button} disabled={pending} onClick={()=>void load()}>{pending?"Consultando…":"Gerar ou consultar Pix"}</button>}
    {error&&<p className="text-sm text-danger-text" role="alert">{error}</p>}
  </section>;
}
