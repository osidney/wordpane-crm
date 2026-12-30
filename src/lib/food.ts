import { z } from "zod";

export const foodStates = {
  awaiting: "Aguardando pagamento", new: "Novo", preparing: "Em preparo", ready: "Pronto",
  dispatched: "Saiu para entrega", completed: "Concluído", cancelled: "Cancelado",
} as const;
export const payStates = {
  pending: "Pendente", paid: "Pago", onsite: "Na entrega ou retirada", failed: "Falhou", refunded: "Estornado", review: "Em revisão",
} as const;
export const foodKinds = { pickup: "Retirada", delivery: "Entrega", table: "Mesa" } as const;
export const foodSources = { web: "Cardápio", whatsapp: "WhatsApp", ifood: "iFood" } as const;
export const foodState = z.enum(Object.keys(foodStates) as (keyof typeof foodStates)[]);
const name = z.string().trim().min(1).max(80);
const code = z.string().regex(/^[a-z0-9-]{1,45}$/);
const option = z.object({ id: code, name, cents: z.number().int().min(0).max(10000000) });
const distinct = (ids: string[]) => new Set(ids).size === ids.length;
export const recipeSchema = z.object({
  sizes: z.array(option).max(10),
  groups: z.array(z.object({
    id: code, name, min: z.number().int().min(0).max(15), max: z.number().int().min(1).max(15),
    options: z.array(option).min(1).max(25),
  }).refine(group => group.min <= group.max && group.max <= group.options.length && distinct(group.options.map(item => item.id)),
    "Confira os limites e as opções do grupo.")).max(10),
}).refine(recipe => distinct(recipe.sizes.map(size=>size.id)) && distinct(recipe.groups.map(group=>group.id)),
  "Cada tamanho e grupo precisa de um código diferente.");
export const cartSchema = z.array(z.object({
  product: z.uuid(), half:z.uuid().optional(), size: code.optional(),
  extras: z.record(code,z.array(code).max(15)).default({}),
  qty: z.number().int().min(1).max(30),
  note: z.string().trim().max(240).default(""),
})).min(1).max(30);
export const foodPhone = (raw: string) => {
  const digits=raw.replace(/\D/g,"");
  return digits.replace(/^55(?=\d{10,11}$)/,"");
};
export const checkoutSchema = z.object({
  requestId: z.uuid(), buyer: z.string().trim().min(2).max(100), phone: z.string().max(35).transform(foodPhone).pipe(z.string().regex(/^\d{10,11}$/)),
  document: z.string().max(24).transform(value=>value.replace(/\D/g,"")).optional(),
  fulfillment: z.enum(["pickup","delivery","table"]), payment: z.enum(["onsite","pix","card"]),
  tableNumber:z.number().int().min(1).max(500).optional(),
  coupon:z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/).optional(),credit:z.uuid().optional(),
  zip: z.string().max(12).transform(value=>value.replace(/\D/g,"")).optional(),
  address: z.string().trim().max(330).optional(),
  scheduledAt: z.union([z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),z.literal("")]).optional(),
  cart: cartSchema, note: z.string().trim().max(400).default(""), prefill: z.uuid().optional(),
});
export type Cart = z.infer<typeof cartSchema>;
export type Checkout = z.infer<typeof checkoutSchema>;
export type Product = { id: string; name: string; category:string; description:string; photo:string; price: number; available:boolean; featured?:boolean; pizza?:boolean; combo?:boolean; cost?:number|null; recipe: z.infer<typeof recipeSchema> };
export type FoodLine = { cartItem?:Cart[number]; name:string; qty:number; cents:number; size:string; extras:string[]; note:string };
export const moneyFood=(cents:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(cents/100);
export class FoodError extends Error {}

export function priceFoodCart(cart:Cart, catalog:Product[]) {
  const products=new Map(catalog.map(product=>[product.id,product]));
  const lines=cart.map(row=>{
    const product=products.get(row.product);
    if(!product?.available) throw new FoodError("Um item não está mais disponível.");
    const size=product.recipe.sizes.find(value=>value.id===row.size);
    if(product.recipe.sizes.length ? !size : !!row.size) throw new FoodError("Confira o tamanho de "+product.name+".");
    let cents=product.price+(size?.cents??0);
    let title=product.name;
    if(row.half){
      const other=products.get(row.half);
      const otherSize=other?.recipe.sizes.find(s=>s.name===size?.name);
      if(!product.pizza||!other?.available||!other.pizza||other.id===product.id||other.category!==product.category||
        (size?!otherSize:other.recipe.sizes.length>0)) throw new FoodError("Escolha outro sabor disponível no mesmo tamanho e categoria.");
      cents=Math.max(cents,other.price+(otherSize?.cents??0));
      title="½ "+product.name+" + ½ "+other.name;
    }
    const extras:string[]=[];
    if(Object.keys(row.extras).some(key=>!product.recipe.groups.some(group=>group.id===key))) throw new FoodError("Um grupo de adicionais mudou. Atualize o carrinho.");
    for(const group of product.recipe.groups){
      const picks=row.extras[group.id]??[];
      if(!distinct(picks)||picks.length<group.min||picks.length>group.max) throw new FoodError("Confira as escolhas em "+group.name+".");
      for(const key of picks){
        const add=group.options.find(value=>value.id===key);
        if(!add) throw new FoodError("Um adicional mudou. Atualize o carrinho.");
        cents+=add.cents;
        extras.push(add.name);
      }
    }
    return {name:title,qty:row.qty,cents,size:size?.name??"",extras,note:row.note};
  });
  const subtotal=lines.reduce((sum,line)=>sum+line.cents*line.qty,0);
  if(subtotal>10000000) throw new FoodError("O pedido ultrapassou o valor permitido.");
  return {lines,subtotal};
}
