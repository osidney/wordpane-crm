import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { consentStatus } from "@/server/campaigns/consent";
import { sendText } from "@/server/inbox/send";
import { foodPhone } from "@/lib/food";

type Reminder={id:string;org:string;slug:string;shop:string;conversation:string;contact:string;phone:string};

// Um rascunho ou uma prévia de link por si só nunca autoriza contato.
export async function eligibleCarts(){
  const sql=getSql();
  return sql<Reminder[]>`
    select f.id,f.organization_id org,s.slug,s.name shop,f.conversation_id conversation,p.id contact,
      regexp_replace(p.phone,'[^0-9]','','g') as phone
    from food_cart f join food_shop s on s.id=f.shop_id and s.organization_id=f.organization_id
    join conversation c on c.id=f.conversation_id and c.organization_id=f.organization_id and c.channel='whatsapp'
    join contact p on p.organization_id=c.organization_id and p.id=c.contact_id
    where s.published and s.recover and not s.paused and f.mode='cart' and f.reminded_at is null
      and f.opened_at<now()-interval '30 minutes' and f.expires_at>now()+interval '30 minutes'
      and not c.archived and not c.is_test and p.archived_at is null and p.wa_identity not like '%@g.us'
      and c.last_inbound_at>now()-interval '23 hours' and c.last_message_at<=now()-interval '30 minutes'
      and extract(hour from now() at time zone s.timezone)>=9 and extract(hour from now() at time zone s.timezone)<20
      and extract(isodow from now() at time zone s.timezone)=any(s.weekdays)
      and (now() at time zone s.timezone)::time between s.opens_at and s.closes_at
      and exists(select 1 from settings_module m where m.organization_id=s.organization_id and m.module='food')
      and exists(select 1 from settings_module m where m.organization_id=s.organization_id and m.module='campaigns')
      and crm_label_audience(p.organization_id,p.id,null::uuid,null::uuid)
      and (select bool_and(w.allowed) from wa_marketing_permission w where w.organization_id=p.organization_id
        and crm_cadence_number(w.phone)=crm_cadence_number(p.phone)) is true
      and exists(select 1 from message m where m.organization_id=c.organization_id and m.conversation_id=c.id
        and m.direction='out' and m.status in ('sent','delivered','read') and m.created_at>=f.created_at
        and strpos(m.text,'carrinho='||f.id::text)>0)
      and not exists(select 1 from food_cart more where more.conversation_id=f.conversation_id
        and more.organization_id=f.organization_id and more.created_at>f.created_at)
      and not exists(select 1 from food_order o where o.organization_id=f.organization_id
        and (o.cart_id=f.id or (o.contact_id=p.id and o.created_at>=f.created_at)))
    order by f.opened_at desc limit 20`;
}

export async function remindFoodCarts(){
  const sql=getSql();
  for(const row of await eligibleCarts()){
    if(!/^55\d{10,11}$/.test(row.phone)||!await consentStatus(row.org,row.phone))continue;
    const claimed=await sql.begin(async tx=>{
      await tx`select pg_advisory_xact_lock(hashtextextended(${row.org+":"+row.contact},0))`;
      return tx`update food_cart f set reminded_at=now()
        where f.organization_id=${row.org} and f.id=${row.id} and f.reminded_at is null
        and exists(select 1 from food_shop s where s.id=f.shop_id and s.recover and s.published and not s.paused)
        and not exists(select 1 from food_cart a join conversation c on c.id=a.conversation_id and c.organization_id=a.organization_id
          where a.organization_id=f.organization_id and c.contact_id=${row.contact} and a.reminded_at>now()-interval '24 hours')
        and not exists(select 1 from food_order o where o.organization_id=f.organization_id
          and (o.cart_id=f.id or (o.contact_id=${row.contact} and o.created_at>=f.created_at))) returning f.id`;
    });
    if(!claimed.length)continue;
    const url=new URL("/cardapio/"+row.slug,getEnv().APP_BASE_URL);
    url.searchParams.set("carrinho",row.id);
    try{
      await sendText({organizationId:row.org,conversationId:row.conversation,expectedPhone:"55"+foodPhone(row.phone),
        text:"Sua sacola em "+row.shop+" ficou aberta. Se quiser continuar, confira os itens e o total em "+url.href+"\nPara não receber mais lembretes, responda SAIR."});
    }catch{
      // Preserva a reserva em respostas incertas para evitar disparo em duplicidade.
      await sql`update food_cart set reminder_failed=true where id=${row.id} and organization_id=${row.org}`;
    }
  }
}
