"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Bike, Clock3, Gift, History, MessageCircle, Pencil, Search, ShoppingBag, Star, Utensils } from "lucide-react";
import { FoodError, moneyFood, priceFoodCart, type Cart, type Product } from "@/lib/food";
import { CustomizeItem, ProductRow, Quantity } from "./item";
import { CheckoutForm } from "./checkout";
import { Cover, storeTheme } from "./cover";
import { sendFood, foodDate, readDetails, saveDetails, type PublicShop, type SavedDetails } from "./portal";
import s from "./delivery.module.css";

type Props={
  shop:PublicShop;menu:Product[];initial:Cart;messages:string;selection:string[];
  cartId?:string;table?:number;credit?:{id:string;value:number;apply:boolean};
};
const clean=(value:string)=>value.trim().normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();

export function FoodStore({shop,menu,initial,messages,selection,cartId,table,credit}:Props) {
  const [cart,setCart]=useState(initial);
  const [selected,setSelected]=useState<{product:Product;index?:number}|null>(null);
  const [category,setCategory]=useState("");
  const [term,setTerm]=useState("");
  const [busy,setBusy]=useState(false);
  const [warning,setWarning]=useState("");
  const [saved,setSaved]=useState<SavedDetails>({orders:[]});
  const [bagVisible,setBagVisible]=useState(false);
  const bag=useRef<HTMLElement>(null);

  useEffect(()=>{
    setSaved(readDetails(shop.storageKey));
    if(!bag.current||typeof IntersectionObserver==="undefined")return;
    const observer=new IntersectionObserver(([entry])=>setBagVisible(!!entry?.isIntersecting));
    observer.observe(bag.current);
    return ()=>observer.disconnect();
  },[shop.storageKey]);

  useEffect(()=>{
    if(!cartId)return;
    const mark=()=>{
      if(document.visibilityState!=="visible")return;
      document.removeEventListener("visibilitychange",mark);
      void sendFood(shop.slug,{op:"opened",id:cartId}).catch(()=>{});
    };
    document.addEventListener("visibilitychange",mark);
    mark();
    return ()=>document.removeEventListener("visibilitychange",mark);
  },[cartId,shop.slug]);

  const active=!shop.paused&&(shop.open||shop.scheduled)&&!!(shop.pickup||shop.delivery||(shop.open&&shop.tables))&&(shop.onsite||shop.pix);
  const {lines,subtotal}=priceFoodCart(cart,menu);
  const count=cart.reduce((sum,line)=>sum+line.qty,0);
  const text=clean(term);
  const matches=menu.filter(item=>clean([item.name,item.description,item.category].join(" ")).includes(text));
  const selectionIds=new Set(selection);
  const specials=[
    {id:"selected",name:"Para você",items:matches.filter(item=>selectionIds.has(item.id))},
    {id:"featured",name:"Destaques",items:matches.filter(item=>item.featured)},
    {id:"combo",name:"Combos",items:matches.filter(item=>item.combo)},
  ];
  // A shop may also use "Combos" as a category. Avoid identical tabs.
  const categories=new Map<string,Product[]>();
  for(const item of matches){
    const categoryItems=categories.get(item.category)??[];
    categoryItems.push(item);
    categories.set(item.category,categoryItems);
  }
  const filters=[...specials];
  for(const [name,items] of categories){
    const special=specials.find(group=>group.items.length&&clean(group.name)===clean(name));
    if(special)special.items=[...new Set([...special.items,...items])];
    else filters.push({id:"category-"+name,name,items});
  }
  const seen=new Set<string>();
  const groups=filters.filter(group=>!category||category===group.id).map(group=>({
    ...group,items:group.items.filter(item=>!seen.has(item.id)&&seen.add(item.id)),
  })).filter(group=>group.items.length);
  const suggestions=menu.filter(item=>!cart.some(row=>row.product===item.id||row.half===item.id));
  const firstCategory=menu.find(item=>item.id===cart[0]?.product)?.category;
  const suggestion=suggestions.find(item=>item.featured)||suggestions.find(item=>item.category!==firstCategory);
  const status=!active?shop.paused?"Pedidos pausados":"Fechado":shop.open?"Aberto":"Só agendamento";

  function change(next:Cart){
    if(next.length>30)throw new FoodError("A sacola já tem 30 itens diferentes.");
    priceFoodCart(next,menu);
    setWarning("");
    setCart(next);
  }
  function adjust(index:number,qty:number){
    if(busy)return;
    try { change(cart.flatMap((line,i)=>i!==index?[line]:qty>0?[{...line,qty}]:[])); }
    catch(failure){setWarning(failure instanceof FoodError?failure.message:"Confira a sacola.");}
  }
  function forget(){
    if(saveDetails(shop.storageKey,{orders:[]})) {
      setSaved({orders:[]});
      setWarning("Endereço e links salvos foram removidos deste dispositivo.");
    } else setWarning("Não foi possível limpar o armazenamento deste dispositivo.");
  }

  return <main className={s.page} style={storeTheme(shop.brand)}>
    <div className={s.layout}>
      <section className={s.box} id="menu" aria-label="Cardápio">
        <Cover shop={shop}/>
        <div className={s.pad}>
          <div className={s.split}>
            <span className={active&&shop.open?s.pill:s.warning}>{status}</span>
            {shop.delivery&&!table?<span className={s.sub}><Bike size={17}/>{shop.prep+shop.delivery.minutes} min ou mais · {shop.delivery.fee?"a partir de "+moneyFood(shop.delivery.fee):"consulte a taxa"}</span>
              :<span className={s.sub}><Clock3 size={16}/>Preparo em {shop.prep} min</span>}
          </div>
          <div className={s.split}>
            <small>Atendimento das {shop.opens.slice(0,5)} às {shop.closes.slice(0,5)}{table&&" · Mesa "+table}</small>
            {shop.phone&&<a className={s.link} href={"https://wa.me/55"+shop.phone} target="_blank" rel="noopener noreferrer"><MessageCircle size={16}/>Falar com a loja</a>}
          </div>
          {!active&&<p className={s.callout} role="status">Os pedidos estão indisponíveis no momento.</p>}
          {messages&&<p role="status" className={s.callout}>{messages}</p>}
          {!!(shop.cashback||shop.loyalty)&&<p className={s.reward}><Gift size={17}/>{[shop.cashback&&shop.cashback+"% de volta",shop.loyalty&&shop.loyalty+(shop.loyalty===1?" ponto por real":" pontos por real")].filter(Boolean).join(" e ")} para o próximo pedido</p>}
          <div className={s.split}>
            <h2>Cardápio</h2>
            {count>0&&<a className={s.link} href="#carrinho"><ShoppingBag size={16}/>Ver sacola ({count})</a>}
          </div>
          <label className={s.search}><Search size={17}/><input type="search" aria-label="Buscar no cardápio" placeholder="Buscar no cardápio"
            value={term} onChange={e=>{setTerm(e.target.value);setCategory("");}}/></label>
          <nav className={s.tabs} aria-label="Categorias">
            <button type="button" aria-pressed={!category} onClick={()=>setCategory("")}>Todos</button>
            {filters.filter(group=>group.items.length).map(group=><button type="button" key={group.id} aria-pressed={category===group.id} onClick={()=>setCategory(group.id)}>
              {group.id==="featured"&&<Star size={14} aria-hidden/>}{group.name}
            </button>)}
          </nav>
          {groups.map(group=><section key={group.id}>
            <h3>{group.name}</h3>
            {group.items.map(item=><ProductRow key={item.id} item={item} disabled={busy||!active} onOpen={()=>setSelected({product:item})}/>)}
          </section>)}
          {!groups.length&&<p className={s.callout}>{term?"Nenhum item encontrado. Tente outro termo.":"Nenhum item disponível."}</p>}
        </div>
      </section>

      <aside id="carrinho" ref={bag} className={s.bag} aria-label="Sua sacola">
        <section className={s.box}>
          <header className={s.heading}>
            <span className={s.icon}><ShoppingBag size={20}/></span>
            <h2>Sua sacola</h2>
            <span className={s.pill} aria-live="polite">{count} {count===1?"item":"itens"}</span>
          </header>
          <div className={s.pad}>
            {lines.length?<>
              <ul>{lines.map((line,index)=>{
                const item=menu.find(product=>product.id===cart[index]?.product);
                return <li className={s.line} key={index}>
                  <div className={s.info}>
                    <b>{line.name}</b>
                    <small>{[line.size,...line.extras,line.note].filter(Boolean).join(" · ")}</small>
                  </div>
                  <strong>{moneyFood(line.cents*line.qty)}</strong>
                  <div className={s.controls}>
                    {item&&active&&<button type="button" className={s.link} disabled={busy} onClick={()=>setSelected({product:item,index})} aria-label={"Editar "+line.name}><Pencil size={14}/>Editar</button>}
                    <Quantity name={line.name} qty={line.qty} removable onChange={qty=>adjust(index,qty)}/>
                  </div>
                </li>;
              })}</ul>
              <div className={s.total}><span>Subtotal</span><span>{moneyFood(subtotal)}</span></div>
              {suggestion&&active&&cart.length<30&&<div className={s.suggestion}><h3>Vai bem com seu pedido</h3>
                <ProductRow item={suggestion} onOpen={()=>setSelected({product:suggestion})} disabled={busy}/>
              </div>}
              {active&&<CheckoutForm shop={shop} cart={cart} lines={lines} cartId={cartId} table={table} credit={credit} saved={saved} busy={busy} setBusy={setBusy}/>}
            </>:<div className={s.empty}>
              <Utensils size={26} aria-hidden/><b>Escolha o que vai pedir</b>
              <p>Adicione itens do cardápio para montar sua sacola.</p>
            </div>}
            {warning&&<p role="status" className={s.callout}>{warning}</p>}
            <a href="#menu" className={s.link}>Voltar ao cardápio</a>
          </div>
        </section>
        {!!(saved.orders.length||saved.location)&&<section className={s.box}>
          <header className={s.heading}><span className={s.icon}><History size={20}/></span><h2>Neste dispositivo</h2></header>
          <div className={s.pad}>
            {saved.orders.map(order=><a className={s.split} key={order.id} href={"/cardapio/"+shop.slug+"/pedido/"+order.id}>
              <span>{foodDate(new Date(order.at).toISOString(),shop.timezone)}</span>
              <span className={s.link}>{moneyFood(order.total)}<ArrowRight size={16}/></span>
            </a>)}
            {saved.location&&<small>Endereço salvo para entrega.</small>}
            <button type="button" className={s.link} onClick={forget}>Apagar dados locais</button>
          </div>
        </section>}
      </aside>
    </div>
    {!!count&&!bagVisible&&<a href="#carrinho" className={s.mobileBag}>
      <ShoppingBag size={18}/><span>Ver sacola · {count}</span><strong>{moneyFood(subtotal)}</strong><ArrowRight size={17}/>
    </a>}
    {selected&&<CustomizeItem product={selected.product} menu={menu} close={()=>setSelected(null)}
      existing={selected.index!==undefined?cart[selected.index]:undefined}
      save={line=>{
        change(selected.index===undefined?[...cart,line]:cart.map((row,index)=>index===selected.index?line:row));
        setSelected(null);
      }}/>}
  </main>;
}
