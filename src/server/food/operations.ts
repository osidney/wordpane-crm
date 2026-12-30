import { z } from "zod";
import { getSql } from "@/lib/db";
import { FoodError, foodPhone } from "@/lib/food";
import { zonedWallClockToUtc } from "@/lib/time/slots";

export type Rider = { id:string; name:string; phone:string; active:boolean; jobs:number };
export type Coupon = {
  id:string; code:string; kind:"percent"|"fixed"|"delivery"; value:number;
  minimum:number; expires:string|null; active:boolean; expired:boolean;
};

export async function foodRiders(org:string,shop:string) {
  return getSql()<Rider[]>`select r.id,r.name,r.phone,r.active,count(o.id)::int jobs
    from food_rider r left join food_order o on r.organization_id=o.organization_id
      and r.shop_id=o.shop_id and r.id=o.rider_id and o.state in ('new','preparing','ready','dispatched')
    where r.organization_id=${org} and r.shop_id=${shop}
    group by r.id order by r.active desc,r.name,r.id`;
}

export async function deliveryAssignments(org:string,shop:string,orders:string[]) {
  if (!orders.length) return new Map<string,{id:string;name:string}>();
  const sql=getSql();
  const data=await sql<{orderId:string;id:string;name:string}[]>`
    select o.id "orderId",r.id,r.name from food_order o
    join food_rider r on r.organization_id=o.organization_id and r.shop_id=o.shop_id and r.id=o.rider_id
    where o.organization_id=${org} and o.shop_id=${shop} and o.id in ${sql(orders)}`;
  return new Map(data.map(row=>[row.orderId,row]));
}

export const riderFields=z.object({
  rider:z.uuid().optional(),
  name:z.string().trim().min(2).max(100),
  phone:z.string().trim().max(30).default("").transform(foodPhone).pipe(z.string().regex(/^(?:\d{10,11})?$/)),
  active:z.literal("on").optional(),
});

export async function saveRider(org:string,shop:string,input:unknown) {
  const parsed=riderFields.parse(input), sql=getSql();
  if(!parsed.rider) {
    await sql`insert into food_rider(organization_id,shop_id,name,phone,active)
      values(${org},${shop},${parsed.name},${parsed.phone},${!!parsed.active})`;
    return;
  }
  const [row]=await sql`update food_rider set name=${parsed.name},phone=${parsed.phone},active=${!!parsed.active}
    where organization_id=${org} and shop_id=${shop} and id=${parsed.rider} returning id`;
  if(!row) throw new FoodError("Entregador indisponível nesta loja.");
}

// The rider and the order must still be eligible after concurrent edits or a dispatch.
export async function assignRider(org:string,shop:string,input:unknown) {
  const {order,rider,previous}=z.object({
    order:z.uuid(),rider:z.union([z.uuid(),z.literal("")]),previous:z.union([z.uuid(),z.literal("")]),
  }).parse(input);
  await getSql().begin(async tx=>{
    if(rider) {
      const [active]=await tx`select id from food_rider
        where organization_id=${org} and shop_id=${shop} and id=${rider} and active for share`;
      if(!active) throw new FoodError("Escolha um entregador ativo desta loja.");
    }
    const [changed]=await tx`update food_order set rider_id=${rider||null},updated_at=now()
      where organization_id=${org} and shop_id=${shop} and id=${order}
      and rider_id is not distinct from ${previous||null}::uuid
      and fulfillment='delivery' and delivery_owner='store' and state in ('new','preparing','ready')
      returning id`;
    if(!changed) throw new FoodError("Este pedido mudou ou a entrega não é da loja. Atualize a fila.");
  });
}

export async function foodCoupons(org:string,shop:string) {
  return getSql()<Coupon[]>`select id,code,kind,value,minimum,expires_at::text expires,active,
    coalesce(expires_at<=now(),false) expired from food_coupon
    where organization_id=${org} and shop_id=${shop}
    order by active desc,expired,code`;
}
const cents=z.string().trim().regex(/^\d{1,5}(?:[,.]\d{1,2})?$/)
  .transform(value=>Math.round(Number(value.replace(",","."))*100));

export const couponFields=z.object({
  code:z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/),
  minimum:cents.default(0),
  expires:z.union([z.iso.date(),z.literal("")]).default(""),
}).and(z.discriminatedUnion("kind",[
  z.object({kind:z.literal("percent"),value:z.coerce.number().int().min(1).max(100)}),
  z.object({kind:z.literal("fixed"),value:cents.pipe(z.number().min(1))}),
  z.object({kind:z.literal("delivery")}),
]));

export async function addCoupon(org:string,shop:string,timezone:string,input:unknown) {
  const data=couponFields.parse(input);
  const expiration=data.expires?zonedWallClockToUtc(data.expires,"23:59",timezone):null;
  if(expiration) expiration.setMinutes(expiration.getMinutes()+1);
  if(data.expires&&(!expiration||expiration.getTime()<=Date.now())) throw new FoodError("Escolha hoje ou uma data futura para o vencimento.");
  const [row]=await getSql()`insert into food_coupon(organization_id,shop_id,code,kind,value,minimum,expires_at,active)
    values(${org},${shop},${data.code},${data.kind},${data.kind==="delivery"?0:data.value},${data.minimum},${expiration},true)
    on conflict do nothing returning id`;
  if(!row) throw new FoodError("Este código de cupom já existe nesta loja.");
}

export async function toggleCoupon(org:string,shop:string,input:unknown) {
  const data=z.object({coupon:z.uuid(),active:z.enum(["yes","no"])}).parse(input);
  const [row]=await getSql()`update food_coupon set active=${data.active==="yes"}
    where organization_id=${org} and shop_id=${shop} and id=${data.coupon}
    and (${data.active==="no"} or expires_at is null or expires_at>now()) returning id`;
  if(!row) throw new FoodError("Cupom indisponível ou vencido.");
}

export async function foodLabels(org:string) {
  return getSql()<{id:string;name:string}[]>`
    select id,name from crm_label l where organization_id=${org} and crm_workflow_writable(l) order by name,id`;
}
