"use client";

import { useState } from "react";
import { Minus, Plus, ShoppingBag, Trash2, Utensils } from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { FoodError, moneyFood, priceFoodCart, type Cart, type Product } from "@/lib/food";
import { halfChoices, lowestPrice } from "./portal";
import s from "./delivery.module.css";

export function Quantity({qty,name,onChange,removable=false}:{
  qty:number;name:string;onChange:(next:number)=>void;removable?:boolean;
}){
  const remove=removable&&qty===1;
  return <div className={s.stepper}>
    <button type="button" disabled={!removable&&qty<=1} aria-label={(remove?"Remover ":"Diminuir ")+name} onClick={()=>onChange(qty-1)}>
      {remove?<Trash2 size={16}/>:<Minus size={16}/>}
    </button>
    <strong>{qty}</strong>
    <button type="button" disabled={qty>=30} aria-label={"Aumentar "+name} onClick={()=>onChange(qty+1)}><Plus size={16}/></button>
  </div>;
}

export function ProductRow({item,onOpen,disabled}:{
  item:Product;onOpen:()=>void;disabled:boolean;
}) {
  return <article className={s.product}>
    <button type="button" className={s.productInfo} onClick={onOpen} disabled={disabled} aria-label={"Ver "+item.name}>
      <span className={s.thumb}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {item.photo?<img src={item.photo} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<Utensils size={25} aria-hidden/>}
      </span>
      <span className={s.info}>
        <b>{item.name}</b>
        {item.description&&<small>{item.description}</small>}
        <span className={s.price}>{item.recipe.sizes.length||item.recipe.groups.length?"A partir de ":""}{lowestPrice(item)}</span>
      </span>
    </button>
    <button type="button" className={s.quickAdd} aria-label={"Adicionar "+item.name} onClick={onOpen} disabled={disabled}>
      <Plus size={19} aria-hidden/>
    </button>
  </article>;
}

export function CustomizeItem({product,menu,existing,close,save,action}:{
  product:Product;menu:Product[];existing?:Cart[number];action?:string;close:()=>void;save:(item:Cart[number])=>void;
}){
  const [draft,setDraft]=useState<Cart[number]>(existing??{
    product:product.id,size:product.recipe.sizes[0]?.id,qty:1,note:"",extras:{},
  });
  const [error,setError]=useState("");
  const halves=halfChoices(product,menu,draft.size);
  function update(values:Partial<Cart[number]>){
    setDraft({...draft,...values});
    setError("");
  }
  let amount:number|undefined;
  try {amount=priceFoodCart([draft],menu).subtotal;} catch {/* Show the group validation when adding. */}
  const confirm=()=>{
    try {save(draft);}
    catch(failure){setError(failure instanceof FoodError?failure.message:"Confira as opções escolhidas.");}
  };
  return <CrmDialog icon={ShoppingBag} title={product.name} onClose={close}
    footer={<div className={s.stack}>
      {error&&<p role="alert" className={s.error}>{error}</p>}
      <div className={s.split}>
        <Quantity name={product.name} qty={draft.qty} onChange={qty=>update({qty})}/>
        <button type="button" className={s.primary} onClick={confirm}>
          {action??(existing?"Atualizar item":"Adicionar à sacola")}{amount!==undefined&&" · "+moneyFood(amount)}
        </button>
      </div>
    </div>}>
    <div className={s.stack}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {product.photo&&<img src={product.photo} alt="" className={s.preview} referrerPolicy="no-referrer"/>}
      {product.description&&<p className={s.sub}>{product.description}</p>}
      {!!product.recipe.sizes.length&&<label className={s.field}>Tamanho
        <select value={draft.size} onChange={e=>update({size:e.target.value,half:undefined})}>
          {product.recipe.sizes.map(size=><option key={size.id} value={size.id}>{size.name} · {moneyFood(product.price+size.cents)}</option>)}
        </select>
      </label>}
      {!!halves.length&&<label className={s.field}>Segundo sabor
        <select value={draft.half??""} onChange={e=>update({half:e.target.value||undefined})}>
          <option value="">Só {product.name}</option>
          {halves.map(entry=><option key={entry.id} value={entry.id}>½ {entry.name} · {moneyFood(entry.cents)}</option>)}
        </select>
        <small>Na pizza meio a meio, vale o sabor de maior preço e os adicionais desta pizza.</small>
      </label>}
      {product.recipe.groups.map(group=>{
        const picks=draft.extras[group.id]??[];
        return <fieldset key={group.id} className={s.options}>
          <legend>{group.name}</legend>
          <small>{group.min?"Escolha de "+group.min+" a "+group.max:"Escolha até "+group.max} · {picks.length} {picks.length===1?"selecionado":"selecionados"}</small>
          {group.options.map(option=>{
            const checked=picks.includes(option.id);
            return <label className={s.check} key={option.id}>
              <input type="checkbox" checked={checked} disabled={!checked&&picks.length>=group.max} onChange={()=>{
                const selected=checked?picks.filter(id=>id!==option.id):[...picks,option.id];
                update({extras:{...draft.extras,[group.id]:selected}});
              }}/>
              {option.name}{!!option.cents&&<strong>+ {moneyFood(option.cents)}</strong>}
            </label>;
          })}
        </fieldset>;
      })}
      <label className={s.field}>Observação do item
        <textarea rows={2} value={draft.note} onChange={event=>update({note:event.target.value})} maxLength={240} placeholder="Ex. Sem cebola"/>
      </label>
    </div>
  </CrmDialog>;
}
