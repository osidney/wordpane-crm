"use client";

import { useEffect,useState } from "react";
import { Button } from "@/components/ui/button";
import { formatMoneyCents } from "@/lib/money";
import type { CatalogCardProduct,NativeCatalogProduct } from "@/lib/uazapi-catalog";
import type { UazInteractive } from "@/lib/uazapi-interactive";

type Draft = Extract<UazInteractive,{type:"carousel"}>;
type LocalItem = {id:string;name:string;imageUrl:string;description:string;sku:string;unit:string;unitCents:number};

export function CatalogCardFields({draft,onChange,endpoint,disabled}:{
  draft:Draft;onChange:(value:Draft)=>void;endpoint?:string;disabled?:boolean;
}) {
  const [local,setLocal] = useState<CatalogCardProduct[]>([]);
  const [remote,setRemote] = useState<NativeCatalogProduct[]>([]);
  const [next,setNext] = useState("");
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [loaded,setLoaded] = useState(false);
  useEffect(()=>{
    const abort = new AbortController();
    fetch("/api/agro/catalog",{cache:"no-store",signal:abort.signal})
      .then(async response=>{
        if (!response.ok) return;
        const {products}:{products:LocalItem[]} = await response.json();
        if (!abort.signal.aborted) setLocal(products.map(item=>({ ...item,
          priceLabel:item.unitCents ? formatMoneyCents(item.unitCents,"BRL") ?? "" : "",
        })));
      }).catch(()=>{});
    return ()=>abort.abort();
  },[]);

  async function load(cursor?:string) {
    if (!endpoint || busy) return;
    setBusy(true);setError("");
    try {
      const url = endpoint+(cursor ? "&"+new URLSearchParams({after:cursor}) : "");
      const response=await fetch(url,{cache:"no-store"});
      const data=await response.json();
      if (!response.ok) throw Error(data.error?.message ?? "Não foi possível consultar o catálogo.");
      const enabled:NativeCatalogProduct[]=data.products.filter((item:NativeCatalogProduct)=>!item.hidden&&!item.restricted&&item.imageUrl);
      setRemote(previous=>cursor ? [...new Map([...previous,...enabled].map(item=>[item.id,item])).values()] : enabled);
      setNext(data.next ?? "");setLoaded(true);
    } catch(e){setError(e instanceof Error ? e.message : "Não foi possível consultar o catálogo.");}
    finally {setBusy(false);}
  }

  function fill(index:number,product:CatalogCardProduct) {
    const text=[product.name,product.sku&&!product.sku.startsWith("wordpane-") && "SKU "+product.sku,product.unit,
      product.priceLabel || "Sob consulta",product.description].filter(Boolean).join("\n");
    onChange({...draft,text:draft.text || "Confira os produtos e solicite sua cotação.",cards:draft.cards.map((card,i)=>i!==index ? card : {
      text:text.slice(0,1024),image:product.imageUrl,
      buttons:[{type:"REPLY",text:"Solicitar cotação",id:("Quero cotar "+product.name).replace(/[|\r\n]/g," ").slice(0,2048)}],
    })});
  }

  if (!endpoint && !local.length) return null;
  const inputs = [local,remote];
  return <fieldset className="min-w-0 space-y-2 rounded-xl border bg-subtle p-3" disabled={disabled}>
    <legend className="px-1 text-sm font-medium">{local.length && !remote.length ? "Preencher com produtos do Agro" : "Preencher com produtos"}</legend>
    {endpoint && <div className="flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={()=>void load()}>
        {busy && !next ? "Consultando…" : "Buscar catálogo do WhatsApp"}
      </Button>
      {!!next && <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={()=>void load(next)}>Mais produtos</Button>}
    </div>}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {loaded && !remote.length && <p className="text-sm text-text-3">Nenhum produto disponível com imagem nesta página.</p>}
    {inputs.some(group=>group.length) && draft.cards.map((_,index)=>
      <label key={index} className="grid min-w-0 gap-1 text-sm">
        Cartão {index+1}
        <select className="w-full rounded-md border bg-background px-2 py-2 text-sm" value="" onChange={event=>{
          const [group,position]=event.target.value.split(":").map(Number);
          const product=group===undefined || position===undefined ? undefined : inputs[group]?.[position];
          if (product) fill(index,product);
        }}>
          <option value="">Selecionar produto</option>
          {inputs.map((items,group)=>items.length>0&&<optgroup key={group} label={group===0 ? "Agro" : "Catálogo do WhatsApp"}>
            {items.map((item,position)=><option key={item.id} value={group+":"+position}>{item.name}</option>)}
          </optgroup>)}
        </select>
      </label>)}
  </fieldset>;
}
