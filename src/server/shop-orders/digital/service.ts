import type { ISql } from "postgres";
import { decryptSecret, encryptSecret, type EncryptedValue } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import type { DigitalShopProvider } from "@/lib/shop-orders";
import { contactProfileDetail } from "@/server/contact-profile";
import { normalizeShopPhone } from "../providers";
import { digitalDocument, digitalEmail, type Buyer, type DigitalEvent } from "./payload";

type Connection = {id:string; organization_id:string;provider:DigitalShopProvider;credentials:EncryptedValue};
type MatchRow = {
  id:string;name:string;phone:string|null;notes:string;ficha:Record<string,string>;aiPaused:boolean;directoryProfile:EncryptedValue|null;
};

export function listDigitalConnections(org:string) {
  return getSql()<{id:string;name:string;account:string;provider:DigitalShopProvider;last_sync:string|null;orders:number;unlinked:number}[]>`
    select c.id,c.name,c.account,c.provider,c.last_sync::text,
      count(o.external_id)::int as orders,count(o.external_id) filter(where o.contact_id is null)::int as unlinked
    from shop_order_connection c left join shop_order o on o.organization_id=c.organization_id and o.connection_id=c.id
    where c.organization_id=${org} and c.mode='digital'
    group by c.id order by c.name,c.id`;
}

export async function saveDigitalConnection(org:string,input:{name:string;account:string;provider:DigitalShopProvider;secret:string}) {
  const sql=getSql();
  const [row]=await sql<{id:string}[]>`insert into shop_order_connection(organization_id,provider,name,account,credentials,mode)
    values(${org},${input.provider},${input.name},${input.account},${JSON.stringify(encryptSecret(input.secret))}::text::jsonb,'digital')
    on conflict (organization_id,provider,account) do update set name=excluded.name,credentials=excluded.credentials
    returning id`;
  return row!.id;
}

export async function digitalConnection(id:string) {
  const [row]=await getSql()<Connection[]>`select c.id,c.organization_id,c.provider,c.credentials from shop_order_connection c
    join settings_module m on m.organization_id=c.organization_id and m.module='shop_orders'
    where c.id=${id} and c.mode='digital'`;
  return row ? {row,secret:decryptSecret(row.credentials)} : null;
}

export async function matchDigitalBuyer(sql:ISql,org:string,buyer:Buyer):Promise<string|null> {
  if (!buyer.phone&&!buyer.email&&!buyer.document) return null;
  const variants=buyer.phone?[buyer.phone,...(buyer.phone.startsWith("55")&&[12,13].includes(buyer.phone.length)?[buyer.phone.slice(2)]:[])]:[];
  const readProfile=!!buyer.email||!!buyer.document;
  let after="", selected:string|null=null;
  for (;;) {
    const rows=await sql<MatchRow[]>`select id,name,phone,notes,ficha,ai_paused as "aiPaused",directory_profile as "directoryProfile"
      from contact where organization_id=${org} and archived_at is null and id>${after}
        and (regexp_replace(phone,'[^0-9]','','g')=any(${variants}::text[])
          or (${readProfile} and (directory_profile is not null or ficha is not null)))
      order by id limit 200`;
    for (const row of rows) {
      let profile;
      try {profile=contactProfileDetail(row).profile;}
      catch {continue;}
      const actual:Buyer={phone:normalizeShopPhone(row.phone),email:digitalEmail(profile.email),document:digitalDocument(profile.cpfCnpj)};
      const checks=(Object.keys(buyer) as (keyof Buyer)[]).flatMap(key=>buyer[key]&&actual[key]?[buyer[key]===actual[key]]:[]);
      if (!checks.includes(true)) continue;
      if (selected!==null || checks.includes(false)) return null;
      selected=row.id;
    }
    if (rows.length<200) return selected;
    after=rows.at(-1)!.id;
  }
}

const finalized=new Set(["Reembolsado","Cancelado","Em contestação"]);
const waiting=new Set(["Pendente","Recusado","Expirado","Em análise","Autorizado"]);

export async function ingestDigitalOrder(connection:Connection,event:DigitalEvent) {
  return getSql().begin(async sql=>{
    const [current]=await sql`select c.id from shop_order_connection c
      join settings_module m on m.organization_id=c.organization_id and m.module='shop_orders'
      where c.id=${connection.id} and c.organization_id=${connection.organization_id}
        and c.credentials=${JSON.stringify(connection.credentials)}::text::jsonb for update of c`;
    if (!current) return "inactive";
    const org=connection.organization_id, id=connection.id;
    const [receipt]=await sql`insert into shop_digital_event(organization_id,connection_id,event_key)
      values(${org},${id},${event.key}) on conflict do nothing returning event_key`;
    if (!receipt) return "duplicate";
    if (event.subscriptionId&&event.subscriptionAlias) {
      await sql`update shop_order set digital_subscription_id=${event.subscriptionId}
        where organization_id=${org} and connection_id=${id} and digital_subscription_id=${event.subscriptionAlias}`;
    }
    if (event.subscriptionId&&event.subscription) {
      await sql`insert into shop_digital_subscription(organization_id,connection_id,external_id,status,renewal_at,updated_at)
        values(${org},${id},${event.subscriptionId},${event.subscription},${event.renewal}::timestamptz,${event.timestamp}::timestamptz)
        on conflict(connection_id,external_id) do update set status=excluded.status,
          renewal_at=case when excluded.status in ('Cancelada','Expirada','Inativa','Encerrada') then null
            else coalesce(excluded.renewal_at,shop_digital_subscription.renewal_at) end,updated_at=excluded.updated_at
        where not ${event.subscriptionSnapshot} and excluded.updated_at>=shop_digital_subscription.updated_at`;
    }
    if (event.order) {
      const order=event.order;
      const orderTimestamp=event.orderTimestamp??event.timestamp;
      const [previous]=await sql<{contact_id:string|null;digital_link_manual:boolean;digital_live:boolean;updated_at:string;data:typeof order&{access?:string|null}}[]>`
        select contact_id,digital_link_manual,digital_live,updated_at::text,data from shop_order
        where organization_id=${org} and connection_id=${id} and external_id=${order.externalId} for update`;
      const older=previous && (event.historical ? previous.digital_live :
        previous.digital_live&&new Date(orderTimestamp).getTime()<new Date(previous.updated_at).getTime());
      const holdPayment=older || (previous?.data.payment && !event.sourceTime &&
        (finalized.has(previous.data.payment) && order.payment==="Pago" || (finalized.has(previous.data.payment)||previous.data.payment==="Pago") &&
          !!order.payment && waiting.has(order.payment)));
      const data={
        ...order, number:order.number===order.externalId?previous?.data.number??order.number:order.number,
        placedAt:previous?.data.placedAt??order.placedAt,items:older&&previous?.data.items.length?previous.data.items:order.items.length?order.items:previous?.data.items??[],
        amount:older?previous?.data.amount??order.amount:order.amount??previous?.data.amount??null,
        currency:older?previous?.data.currency??order.currency:order.currency??previous?.data.currency??null,
        payment:holdPayment?previous?.data.payment??order.payment:order.payment??previous?.data.payment??null,
        access:older?previous?.data.access??null:event.access??previous?.data.access??null,
      };
      const hasIdentity=Boolean(event.buyer.email||event.buyer.document||event.buyer.phone);
      const contact=previous?.digital_link_manual||(older&&!!previous.contact_id)||!hasIdentity
        ? previous?.contact_id??null : await matchDigitalBuyer(sql,org,event.buyer);
      await sql`insert into shop_order(organization_id,connection_id,external_id,number,contact_id,placed_at,updated_at,data,digital_subscription_id,digital_live)
        values(${org},${id},${data.externalId},${data.number},${contact},${data.placedAt}::timestamptz,
          ${orderTimestamp}::timestamptz,${JSON.stringify(data)}::text::jsonb,${event.subscriptionId},${!event.historical})
        on conflict(connection_id,external_id) do update set
          contact_id=excluded.contact_id,number=excluded.number,placed_at=coalesce(shop_order.placed_at,excluded.placed_at),
          updated_at=case when shop_order.digital_live and excluded.digital_live then greatest(shop_order.updated_at,excluded.updated_at)
            when shop_order.digital_live then shop_order.updated_at else excluded.updated_at end,data=excluded.data,
          digital_live=shop_order.digital_live or excluded.digital_live,
          digital_subscription_id=coalesce(shop_order.digital_subscription_id,excluded.digital_subscription_id)`;
    }
    if(!event.historical) await sql`update shop_order_connection set last_sync=now() where id=${id}`;
    return "ok";
  });
}
