import { z } from "zod";
import { cartSchema, FoodError, moneyFood, priceFoodCart, type Cart, type FoodLine, type Product } from "@/lib/food";
import type { Shop, Order } from "@/server/food/service";

export type PublicShop = Pick<Shop, "slug"|"name"|"description"|"logo"|"phone"|"pickupAddress"|"timezone"|"paused"|"pickup"|"onsite"|"prep"|"opens"|"closes"|"scheduled"|"brand"|"cover"|"card"|"tables"|"cashback"|"loyalty">
  & {storageKey:string;pix:boolean;open:boolean;delivery?:{fee:number;minutes:number}};

export function tableFromLink(value:unknown, tables=0) {
  if(typeof value !== "string" || !/^[1-9]\d{0,2}$/.test(value)) return;
  const table=Number(value);
  if(table<=tables) return table;
}

export function repriceCart(rows:Cart, menu:Product[]) {
  const cart:Cart=[];
  for(const row of rows){
    try {
      const next=[...cart,row];
      if(next.length>30) break;
      priceFoodCart(next,menu);
      cart.push(row);
    } catch (failure) {
      if(!(failure instanceof FoodError)) throw failure;
    }
  }
  return cart;
}

// Only send item choices to the new bag, never notes, customer data or old prices.
export function repeatItems(lines:FoodLine[]) {
  return lines.flatMap(line=>{
    const parsed=cartSchema.safeParse([line.cartItem]);
    return parsed.success?parsed.data.map(item=>({...item,note:""})):[];
  });
}

export function lowestPrice(product:Product) {
  const sizes=product.recipe.sizes;
  const minimum=product.recipe.groups.reduce((sum,group)=>sum+group.options.map(option=>option.cents)
    .sort((a,b)=>a-b).slice(0,group.min).reduce((total,cents)=>total+cents,0),0);
  return moneyFood(product.price+minimum+(sizes.length?Math.min(...sizes.map(size=>size.cents)):0));
}

export function halfChoices(item:Product, menu:Product[], sizeId?:string) {
  if(!item.pizza) return [];
  const size=item.recipe.sizes.find(option=>option.id===sizeId);
  return menu.filter(other=>other.available && other.id!==item.id && other.pizza && other.category===item.category)
    .flatMap(other=>{
      const equivalent=other.recipe.sizes.find(option=>option.name===size?.name);
      if(size?!equivalent:other.recipe.sizes.length>0) return [];
      return [{id:other.id,name:other.name,cents:other.price+(equivalent?.cents??0)}];
    });
}

export function foodDate(value:string, timezone:string) {
  return new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:timezone}).format(new Date(value));
}

export async function sendFood<T>(slug:string, data:unknown): Promise<T> {
  const response=await fetch("/api/cardapio/"+encodeURIComponent(slug),{
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),cache:"no-store",
  });
  const payload=await response.json();
  if(!response.ok) throw new FoodError(payload.error||"Não foi possível concluir o pedido.");
  return payload;
}

const historyItem=z.object({id:z.uuid(),at:z.number().int().positive().max(8640000000000000),total:z.number().int().nonnegative()});
export type RecentOrder = z.infer<typeof historyItem>;
const savedDetails = z.object({
  orders:z.array(historyItem).max(8).default([]),
  location:z.object({zip:z.string().max(9),address:z.string().max(330)}).optional(),
});
export type SavedDetails = z.infer<typeof savedDetails>;

export function readDetails(slug:string):SavedDetails {
  try {
    return savedDetails.parse(JSON.parse(localStorage.getItem("cardapio:"+slug)??"{}"));
  } catch {
    return {orders:[]};
  }
}

export function saveDetails(slug:string, details:SavedDetails) {
  try {
    const key="cardapio:"+slug;
    const safe=savedDetails.parse(details);
    if(safe.orders.length||safe.location) localStorage.setItem(key,JSON.stringify(safe));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

type Milestone={name:string;at?:string;done:boolean;cancelled?:boolean};
export function orderTrail(order:Pick<Order,"state"|"payment"|"payState"|"fulfillment"|"at"|"completed">,events:{state:Order["state"];at:string}[]) {
  const when=(state:Order["state"])=>events.find(event=>event.state===state)?.at;
  const steps:Milestone[]=[{name:"Pedido recebido",at:order.at,done:true}];
  if(order.payment==="pix"||order.payment==="card"){
    const paid=order.payState==="paid"||!!when("new");
    if(paid||order.state!=="cancelled")steps.push({
      name:order.payment==="pix"?"Pix confirmado":"Pagamento confirmado",at:when("new"),done:paid,
    });
  }
  const delivery=order.fulfillment==="delivery";
  const pickup=order.fulfillment==="pickup";
  const stages=[
    {state:"preparing",label:"Em preparo"},
    {state:"ready",label:pickup?"Pronto para retirada":"Pronto"},
    {state:"dispatched",label:"Saiu para entrega"},
    {state:"completed",label:delivery?"Entregue":pickup?"Retirado":"Concluído"},
  ] as const;
  for(const {state,label} of stages){
    if(!delivery&&state==="dispatched")continue;
    const at=when(state)??(state==="completed"?order.completed??undefined:undefined);
    const done=!!at||order.state===state;
    if(done||order.state!=="cancelled")steps.push({name:label,at,done});
  }
  if(order.state==="cancelled")steps.push({name:"Pedido cancelado",at:when("cancelled"),done:true,cancelled:true});
  return steps;
}
