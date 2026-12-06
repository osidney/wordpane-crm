"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Product } from "@/lib/food";

const small="min-h-9 min-w-0 rounded-lg border bg-background px-2 py-1 text-sm";
const button="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-sm font-semibold text-brand-text";
const key=()=>crypto.randomUUID();
const cents=(value:string)=>Math.round(Number(value.replace(",","."))*100)||0;
export function FoodRecipe({initial}:{initial?:Product["recipe"]}){
  const [recipe,setRecipe]=useState<Product["recipe"]>(initial??{sizes:[],groups:[]});
  const update=(type:"sizes"|"groups",id:string,fields:Record<string,unknown>)=>setRecipe(current=>type==="sizes"
    ? {...current,sizes:current.sizes.map(item=>item.id===id?{...item,...fields}:item)}
    : {...current,groups:current.groups.map(item=>item.id===id?{...item,...fields}:item)});
  return <details className="rounded-xl border p-3">
    <summary className="cursor-pointer font-semibold">Tamanhos e adicionais</summary>
    <input type="hidden" name="recipe" value={JSON.stringify(recipe)}/>
    <div className="mt-3 space-y-3">
      <div className="space-y-2">
        <button className={button} type="button" onClick={()=>setRecipe({...recipe,sizes:[...recipe.sizes,{id:key(),name:"",cents:0}]})}><Plus size={15}/> Adicionar tamanho</button>
        {recipe.sizes.map(size=><div className="grid grid-cols-[minmax(0,1fr)_minmax(80px,.5fr)_auto] items-center gap-2" key={size.id}>
          <input className={small} aria-label="Nome do tamanho" value={size.name} onChange={e=>update("sizes",size.id,{name:e.target.value})} placeholder="Ex. Grande" required maxLength={80}/>
          <input className={small} aria-label="Acréscimo do tamanho em reais" defaultValue={(size.cents/100).toFixed(2)} inputMode="decimal" onChange={e=>update("sizes",size.id,{cents:cents(e.target.value)})}/>
          <button type="button" className={button} aria-label="Remover tamanho" onClick={()=>setRecipe({...recipe,sizes:recipe.sizes.filter(i=>i.id!==size.id)})}><Trash2 size={15}/></button>
        </div>)}
      </div>
      <button type="button" className={button} onClick={()=>setRecipe({...recipe,groups:[...recipe.groups,{id:key(),name:"",min:0,max:1,options:[]}]})}><Plus size={15}/> Adicionar grupo</button>
      {recipe.groups.map(group=><div className="space-y-2 rounded-xl border bg-muted p-3" key={group.id}>
        <div className="grid grid-cols-[1fr_auto] gap-2"><input className={small} aria-label="Nome do grupo" value={group.name} required maxLength={80} placeholder="Ex. Molhos"
          onChange={e=>update("groups",group.id,{name:e.target.value})}/>
          <button type="button" className={button} aria-label="Remover grupo" onClick={()=>setRecipe({...recipe,groups:recipe.groups.filter(i=>i.id!==group.id)})}><Trash2 size={15}/></button></div>
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-xs">Mínimo<input className={small} type="number" min={0} max={15} value={group.min} onChange={e=>update("groups",group.id,{min:Number(e.target.value)})}/></label>
          <label className="grid gap-1 text-xs">Máximo<input className={small} type="number" min={1} max={15} value={group.max} onChange={e=>update("groups",group.id,{max:Number(e.target.value)})}/></label>
        </div>
        {group.options.map(extra=><div key={extra.id} className="grid grid-cols-[minmax(0,1fr)_minmax(70px,.5fr)_auto] items-center gap-2">
          <input className={small} aria-label="Nome do adicional" value={extra.name} maxLength={80} placeholder="Ex. Maionese" required
            onChange={e=>update("groups",group.id,{options:group.options.map(item=>item.id===extra.id?{...item,name:e.target.value}:item)})}/>
          <input className={small} aria-label="Acréscimo do adicional em reais" defaultValue={(extra.cents/100).toFixed(2)} inputMode="decimal"
            onChange={e=>update("groups",group.id,{options:group.options.map(item=>item.id===extra.id?{...item,cents:cents(e.target.value)}:item)})}/>
          <button type="button" className={button} aria-label="Remover adicional"
            onClick={()=>update("groups",group.id,{options:group.options.filter(i=>i.id!==extra.id)})}><Trash2 size={15}/></button>
        </div>)}
        <button type="button" className={button} onClick={()=>update("groups",group.id,{options:[...group.options,{id:key(),name:"",cents:0}]})}><Plus size={15}/> Adicionar opção</button>
      </div>)}
    </div>
  </details>;
}
