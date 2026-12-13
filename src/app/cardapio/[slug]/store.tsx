"use client";

import { MaskedInput } from "@/components/ui/masked-input";
import { useState, type FormEvent } from "react";
import { ArrowRight, Clock3, Minus, Plus, ShoppingBag, Store, Truck, Utensils } from "lucide-react";
import { foodPhone, FoodError, moneyFood, priceFoodCart, type Cart, type Product } from "@/lib/food";

type PublicShop={slug:string;name:string;description:string;phone:string;logo:string;pickupAddress:string;timezone:string;paused:boolean;pickup:boolean;onsite:boolean;pix:boolean;prep:number;opens:string;closes:string;scheduled:boolean};
const field="min-h-11 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm";
const solid="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60";
const outline="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm font-semibold";

export function FoodStore({shop,menu,delivery,initial,cartId}:{shop:PublicShop;menu:Product[];delivery:boolean;initial:Cart|null;cartId?:string}){
  const [cart,setCart]=useState<Cart>(initial??[]);
  const [selected,setSelected]=useState<Product|null>(null);
  const [method,setMethod]=useState(shop.pickup?"pickup":"delivery");
  const [payment,setPayment]=useState(shop.pix?"pix":"onsite");
  const [category,setCategory]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const [quote,setQuote]=useState<{total:number;fee:number;estimate:string;input:unknown}|null>(null);
  const [requestId,setRequestId]=useState("");
  const canBuy=!shop.paused&&(shop.pickup||delivery)&&(shop.onsite||shop.pix);
  const tags=[...new Set(menu.map(item=>item.category))];
  let priced;
  try{priced=cart.length?priceFoodCart(cart,menu):null;}catch{priced=null;}
  const count=cart.reduce((sum,item)=>sum+item.qty,0);
  const change=(value:Cart)=>{setCart(value);setQuote(null);setError("");};
  function add(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!selected)return;
    const values=new FormData(event.currentTarget);
    const item:Cart[number]={
      product:selected.id,size:values.get("size")?.toString(),qty:Number(values.get("quantity")),note:String(values.get("note")??""),
      extras:Object.fromEntries(selected.recipe.groups.map(group=>[group.id,values.getAll(group.id).map(String)])),
    };
    if(!item.size)delete item.size;
    try {
      const next=[...cart,item];
      if(next.length>30)throw new FoodError("O carrinho atingiu seu limite.");
      priceFoodCart(next,menu);change(next);setSelected(null);
    }catch(failure){setError(failure instanceof FoodError?failure.message:"Confira as opções escolhidas.");}
  }
  async function send(data:unknown){
    const result=await fetch("/api/cardapio/"+encodeURIComponent(shop.slug),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    const json=await result.json();
    if(!result.ok)throw new FoodError(json.error??"Pedido indisponível.");
    return json;
  }
  async function review(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    setBusy(true);setError("");
    const values=new FormData(event.currentTarget), key=requestId||crypto.randomUUID();
    setRequestId(key);
    const input={
      requestId:key,buyer:String(values.get("buyer")??""),phone:foodPhone(String(values.get("phone")??"")),fulfillment:method,payment,
      document:values.get("document")??undefined,zip:values.get("zip")??undefined,address:values.get("address")??undefined,
      scheduledAt:values.get("scheduledAt")??"",note:values.get("note")??"",cart,prefill:cartId,
    };
    try{setQuote({...await send({op:"quote",checkout:input}),input});}
    catch(failure){setError(failure instanceof Error?failure.message:"Não foi possível revisar o pedido.");}
    finally{setBusy(false);}
  }
  async function confirm(){
    if(!quote)return;
    setBusy(true);setError("");
    try {
      const saved=await send({op:"checkout",checkout:quote.input,expected:quote.total});
      window.location.assign("/cardapio/"+shop.slug+"/pedido/"+saved.id);
    }catch(failure){
      setError(failure instanceof Error?failure.message:"Não foi possível enviar o pedido.");
      setBusy(false);
    }
  }
  return <main className="min-h-screen bg-background">
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-7 sm:py-8">
      <header className="crm-page-heading flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="crm-heading-icon inline-grid shrink-0 place-items-center overflow-hidden rounded-xl border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {shop.logo?<img src={shop.logo} className="size-full object-cover" alt="" referrerPolicy="no-referrer"/>:<Utensils size={23} aria-hidden/>}</span>
          <div className="min-w-0"><h1 className="break-words text-3xl font-bold sm:text-4xl">{shop.name}</h1>
            {shop.description&&<p className="crm-band-muted mt-1 max-w-xl text-sm">{shop.description}</p>}
            <p className="crm-band-muted mt-3 flex items-center gap-2 text-sm"><Clock3 size={16} aria-hidden/>{shop.paused?"Pedidos pausados":shop.opens.slice(0,5)+"–"+shop.closes.slice(0,5)+" · Preparo em cerca de "+shop.prep+" min"}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
        {shop.phone&&<a href={"https://wa.me/55"+shop.phone} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/40 bg-transparent px-3 py-2 text-sm font-semibold text-white">Falar com a loja</a>}
        <a href="#carrinho" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/40 bg-transparent px-3 py-2 text-sm font-semibold text-white"><ShoppingBag size={18} aria-hidden/> Carrinho · {count}</a>
        </div>
      </header>
      {!canBuy&&<p className="rounded-xl border bg-card p-4 text-sm" role="status">A loja está com os pedidos indisponíveis no momento.</p>}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
        <section className="min-w-0 space-y-4" aria-label="Itens do cardápio">
          <nav aria-label="Categorias" className="flex flex-wrap gap-2">
            {["",...tags].map(tag=><button key={tag} className={category===tag?solid:outline} aria-pressed={category===tag} onClick={()=>setCategory(tag)}>{tag||"Todos os itens"}</button>)}
          </nav>
          {tags.filter(tag=>!category||tag===category).map(tag=><section key={tag} className="space-y-3">
            <h2 className="text-xl font-bold">{tag}</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {menu.filter(item=>item.category===tag).map(item=><article key={item.id} className="min-w-0 overflow-hidden rounded-2xl border bg-card">
                {item.photo&&/* A URL da foto é cadastrada pelo estabelecimento. */<div className="aspect-[16/9] overflow-hidden bg-muted">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="size-full object-cover" src={item.photo} alt={item.name} loading="lazy" referrerPolicy="no-referrer"/>
                </div>}
                <div className="flex h-fit min-w-0 flex-col gap-2 p-4">
                  <h3 className="break-words text-base font-bold">{item.name}</h3>
                  {item.description&&<p className="break-words text-sm text-text-2">{item.description}</p>}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <strong>{item.recipe.sizes.length?"A partir de ":""}{moneyFood(item.price+Math.min(...(item.recipe.sizes.length?item.recipe.sizes.map(s=>s.cents):[0])))}</strong>
                    <button disabled={!canBuy} className={solid} onClick={()=>{setSelected(item);setError("");}}><Plus size={16} aria-hidden/> Adicionar <span className="sr-only">{item.name}</span></button>
                  </div>
                </div>
              </article>)}
            </div>
          </section>)}
          {!menu.length&&<p className="rounded-xl border bg-card p-4 text-sm text-text-2">Nenhum item disponível.</p>}
        </section>
        <aside id="carrinho" className="min-w-0 scroll-mt-4 space-y-4 rounded-2xl border bg-card p-4 sm:p-5" aria-label="Seu pedido">
          <h2 className="flex items-center gap-2 text-xl font-bold"><ShoppingBag size={21} aria-hidden/> Seu pedido</h2>
          {cart.length?<ul className="divide-y">{cart.map((line,index)=>{
            const item=menu.find(i=>i.id===line.product), amount=priced?.lines[index];
            return <li key={index} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <div className="min-w-0"><strong className="break-words text-sm">{item?.name??"Item indisponível"}{amount?.size?" · "+amount.size:""}</strong>
                <small className="block text-text-2">{[amount?.extras.join(", "),line.note].filter(Boolean).join(" · ")}</small>
                {!!amount&&<small className="text-text-2">{moneyFood(amount.cents*line.qty)}</small>}
              </div>
              <div className="flex items-center gap-2"><button className="grid size-8 place-items-center rounded-lg border" aria-label={"Diminuir "+item?.name}
                onClick={()=>change(cart.flatMap((x,i)=>i!==index?[x]:x.qty>1?[{...x,qty:x.qty-1}]:[]))}><Minus size={15}/></button>
                <span>{line.qty}</span><button className="grid size-8 place-items-center rounded-lg border" disabled={line.qty>=30} aria-label={"Aumentar "+item?.name}
                  onClick={()=>change(cart.map((x,i)=>i===index?{...x,qty:x.qty+1}:x))}><Plus size={15}/></button>
              </div>
            </li>;
          })}</ul>:<p className="text-sm text-text-2">Adicione itens ao carrinho para fazer o pedido.</p>}
          {priced&&<div className="flex justify-between border-t pt-3"><span>Subtotal</span><strong>{moneyFood(priced.subtotal)}</strong></div>}
          {canBuy&&!!cart.length&&<form className="grid gap-3" onSubmit={review} onChange={()=>{setQuote(null);setError("");}}>
            <div className="grid grid-cols-2 gap-2">
              {shop.pickup&&<button className={method==="pickup"?solid:outline} type="button" onClick={()=>{setMethod("pickup");setQuote(null);}}><Store size={17}/> Retirada</button>}
              {delivery&&<button className={method==="delivery"?solid:outline} type="button" onClick={()=>{setMethod("delivery");setQuote(null);}}><Truck size={17}/> Entrega</button>}
            </div>
            <label className="grid gap-1 text-sm font-medium">Nome<input name="buyer" autoComplete="name" className={field} required minLength={2} maxLength={100}/></label>
            <label className="grid gap-1 text-sm font-medium">WhatsApp<MaskedInput name="phone" type="tel" autoComplete="tel-national" className={field} required maxLength={25} placeholder="(11) 99999-9999"/></label>
            {method==="pickup"&&shop.pickupAddress&&<p className="text-sm text-text-2">Retirada em {shop.pickupAddress}</p>}
            {method==="delivery"&&<>
              <label className="grid gap-1 text-sm font-medium">CEP<input name="zip" inputMode="numeric" autoComplete="postal-code" required className={field} maxLength={9}/></label>
              <label className="grid gap-1 text-sm font-medium">Endereço com número<input name="address" autoComplete="street-address" required className={field} minLength={8} maxLength={330}/></label>
            </>}
            {shop.scheduled&&<label className="grid gap-1 text-sm font-medium">Agendar para outro horário <input type="datetime-local" name="scheduledAt" className={field}/></label>}
            <label className="grid gap-1 text-sm font-medium">Forma de pagamento<select className={field} value={payment} onChange={e=>setPayment(e.target.value)}>
              {shop.pix&&<option value="pix">Pix antecipado</option>}{shop.onsite&&<option value="onsite">{method==="delivery"?"Pagamento na entrega":"Pagamento na retirada"}</option>}
            </select></label>
            {payment==="pix"&&<label className="grid gap-1 text-sm font-medium">CPF ou CNPJ para o Pix<MaskedInput mask="document" name="document" inputMode="numeric" className={field} required maxLength={18}/></label>}
            <label className="grid gap-1 text-sm font-medium">Observação do pedido<textarea name="note" className={field} rows={2} maxLength={400}/></label>
            {!quote&&<button className={solid} type="submit" disabled={busy||!priced}>Revisar pedido <ArrowRight size={16}/></button>}
          </form>}
          {quote&&<div className="space-y-2 rounded-xl border border-brand-soft bg-brand-tint p-3">
            <div className="flex justify-between text-sm"><span>Entrega</span><span>{moneyFood(quote.fee)}</span></div>
            <div className="flex justify-between font-bold"><span>Total</span><span>{moneyFood(quote.total)}</span></div>
            <p className="text-sm">Previsão em {new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:shop.timezone}).format(new Date(quote.estimate))}</p>
            <button type="button" className={solid+" w-full"} disabled={busy} onClick={()=>void confirm()}>Confirmar pedido</button>
          </div>}
          {error&&!selected&&<p role="alert" className="text-sm text-danger-text">{error}</p>}
        </aside>
      </div>
    </div>
    {selected&&<div className="fixed inset-0 z-50 grid place-items-center bg-black/45 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="food-item-name" className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border bg-card p-5 shadow-xl">
        <div className="mb-3 flex items-center justify-between gap-3"><h2 id="food-item-name" className="text-xl font-bold">{selected.name}</h2>
          <button className={outline} onClick={()=>{setSelected(null);setError("");}}>Fechar</button></div>
        <form className="grid gap-3" onSubmit={add}>
          {!!selected.recipe.sizes.length&&<label className="grid gap-1 text-sm font-medium">Tamanho<select name="size" className={field} defaultValue={selected.recipe.sizes[0]?.id}>
            {selected.recipe.sizes.map(size=><option key={size.id} value={size.id}>{size.name} · {moneyFood(selected.price+size.cents)}</option>)}
          </select></label>}
          {selected.recipe.groups.map(group=><fieldset key={group.id} className="space-y-2 rounded-xl border p-3">
            <legend className="font-semibold">{group.name}</legend><p className="text-xs text-text-2">{group.min?"Escolha de "+group.min+" a "+group.max:"Escolha até "+group.max}</p>
            {group.options.map(option=><label key={option.id} className="flex items-center gap-2 text-sm"><input type="checkbox" name={group.id} value={option.id}/>{option.name}{option.cents>0&&" · +"+moneyFood(option.cents)}</label>)}
          </fieldset>)}
          <label className="grid gap-1 text-sm font-medium">Quantidade<input className={field} type="number" name="quantity" min={1} max={30} defaultValue={1} required/></label>
          <label className="grid gap-1 text-sm font-medium">Observação do item<input className={field} name="note" maxLength={240}/></label>
          {error&&<p role="alert" className="text-sm text-danger-text">{error}</p>}
          <button className={solid} type="submit">Adicionar ao carrinho</button>
        </form>
      </section>
    </div>}
  </main>;
}
