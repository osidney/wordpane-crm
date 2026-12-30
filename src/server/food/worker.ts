import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { foodPhone, type foodStates } from "@/lib/food";
import { sendText } from "@/server/inbox/send";
import { reconcileFoodPayments } from "./payment";
import { remindFoodCarts } from "./recovery";
import { pollIFood } from "./ifood";

const statusText:Partial<Record<keyof typeof foodStates,string>>={
  awaiting:"aguarda pagamento",new:"foi recebido pela loja",preparing:"entrou em preparo",ready:"está pronto",dispatched:"saiu para entrega",completed:"foi concluído",cancelled:"foi cancelado",
};

async function notify(){
  const pg=getSql();
  const eligible=Object.keys(statusText);
  const rows=await pg<{id:string;order:string;number:string;online:boolean;conversation:string;org:string;slug:string;state:keyof typeof foodStates;phone:string;expected:string|null}[]>`
    with batch as (
      select e.id,e.state,(o.payment_state='paid' and o.pay_method in ('pix','card')) as online,o.id as "order",o.number::text,o.conversation_id as conversation,o.organization_id as org,s.slug,o.buyer_phone as phone,p.phone as expected
      from food_event e join food_order o on o.organization_id=e.organization_id and o.id=e.order_id and o.state=e.state
      join food_shop s on s.organization_id=o.organization_id and s.id=o.shop_id and s.notify_whatsapp and s.published
      join settings_module m on m.organization_id=s.organization_id and m.module='food'
      join conversation c on c.organization_id=o.organization_id and c.id=o.conversation_id and not c.is_test and c.channel='whatsapp'
      join contact p on p.organization_id=c.organization_id and p.id=c.contact_id and p.id=o.contact_id
      where not c.archived and p.archived_at is null and p.wa_identity not like '%@g.us'
        and (e.state<>'awaiting' or (o.provider_payment is not null and o.payment_state='pending'))
        and e.notice_state='waiting' and e.state=any(${pg.array(eligible)}::text[]) and e.created_at>now()-interval '1 hour'
      order by e.id limit 15 for update of e skip locked
    )
    update food_event e set notice_state='sending' from batch b where e.id=b.id returning b.*`;
  await Promise.allSettled(rows.map(async row=>{
    let state="skipped";
    if(row.expected&&foodPhone(row.expected)===foodPhone(row.phone)){
      const url=new URL("/cardapio/"+row.slug+"/pedido/"+row.order,getEnv().APP_BASE_URL).href;
      try{
        await sendText({organizationId:row.org,conversationId:row.conversation,expectedPhone:"55"+foodPhone(row.phone),
          text:(row.state==="new"&&row.online?"Pagamento confirmado. ":"")+"O pedido #"+row.number+" "+statusText[row.state]+". Acompanhe por aqui: "+url});
        state="sent";
      }catch{state="failed";}
    }
    await pg`update food_event set notice_state=${state} where id=${row.id}`;
  }));
}

async function expire(){
  const sql=getSql();
  await sql`with expired as (
    update food_order set state='cancelled',payment_state=case when payment_state='pending' then 'failed' else payment_state end,pix_payer=null,updated_at=now()
    where state='awaiting' and pay_method in ('pix','card') and created_at<=now()-interval '20 minutes'
    returning id,organization_id
  )
  insert into food_event(organization_id,order_id,state,actor) select organization_id,id,'cancelled','expiração' from expired`;
  await sql`update food_cart set items='[]',selection='[]' where expires_at<now() and (items<>'[]'::jsonb or selection<>'[]'::jsonb)`;
  await sql`delete from food_cart where created_at<now()-interval '31 days'`;
}

let timer:ReturnType<typeof setInterval>|undefined;
let running=false;
export function startFoodWorker(){
  if(timer)return;
  const tick=async()=>{
    if(running)return;
    running=true;
    try{await Promise.allSettled([pollIFood(),notify(),expire(),reconcileFoodPayments(),remindFoodCarts()]);}
    finally{running=false;}
  };
  timer=setInterval(()=>void tick(),30000);
  timer.unref();
}
