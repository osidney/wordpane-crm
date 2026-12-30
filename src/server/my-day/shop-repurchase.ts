import { canUseModule } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { getSql } from "@/lib/db";
import { zonedWallClockToUtc } from "@/lib/time/slots";
import { nativeVisibility } from "@/server/access/scope";

type RepurchasePeriod = {
  viewer: SessionContext;
  memberId: string;
  team: boolean;
  timezone: string;
  now: Date;
  from: string;
  to: string;
};

type Repurchase = {
  conversation: string;
  connection: string;
  item: string;
  name: string;
  title: string;
  due: string;
};

// A suggestion is derived at read time. No task, message or new contact is created.
export async function shopRepurchases(input: RepurchasePeriod) {
  const { viewer, memberId, team, timezone, from, to } = input;
  if (!canUseModule(viewer, "inbox") || (!team && !memberId)) return [];
  const pg = getSql(), org = viewer.organizationId, now = input.now.toISOString();
  const rows = await pg<Repurchase[]>`
    with purchases as (
      select distinct o.contact_id, o.connection_id, i.id item,
        (o.placed_at at time zone ${timezone})::date as day
      from shop_order o
      cross join lateral jsonb_array_elements(o.data->'items') line
      join shop_catalog_visible i on i.organization_id=o.organization_id and i.connection_id=o.connection_id
        and not i.digital and i.available is distinct from false
        and i.data->>'productId'=line->>'productId'
        and i.external_id=coalesce(nullif(line->>'catalogId',''),line->>'productId')
      where o.organization_id=${org} and o.contact_id is not null
        and o.placed_at between ${now}::timestamptz-interval '181 days' and ${now}::timestamptz
        and o.data->>'payment'='Pago'
        and coalesce(o.data->>'status','') not in ('Cancelado','Reembolsado','Estornado','Falhou','Parcialmente reembolsado')
    ), history as (
      select contact_id, connection_id, item, array_agg(day order by day desc) days
      from purchases group by contact_id, connection_id, item having count(*) >= 2
    ), estimated as (
      select contact_id, connection_id, item, days[1] + (days[1]-days[2]) due
      from history where days[1]-days[2] between 7 and 90
    ), visible as (
      select distinct on (e.contact_id) v.id conversation, e.connection_id as connection, e.item,
        p.name, left(concat_ws(' · ',i.data->>'title',i.data->>'variant'),90) title, e.due
      from estimated e
      join shop_catalog_item i on i.organization_id=${org} and i.id=e.item and i.connection_id=e.connection_id
      join contact p on p.organization_id=i.organization_id and p.id=e.contact_id
        and p.archived_at is null and coalesce(p.wa_identity,'') not like '%@g.us'
      join conversation v on v.organization_id=p.organization_id and v.contact_id=p.id and not v.is_test and not v.archived
      where e.due between ${from}::date and ${to}::date
        ${team ? pg`` : pg`and v.assignee_id=${memberId}`} ${nativeVisibility(pg, viewer, "v")}
        and not exists (
          select 1 from shop_order pending where pending.organization_id=p.organization_id
            and pending.contact_id=e.contact_id and pending.connection_id=e.connection_id
            and pending.placed_at >= ${now}::timestamptz-interval '7 days'
            and pending.data->>'payment' in ('Pendente','Aguardando pagamento')
            and coalesce(pending.data->>'status','') not in ('Cancelado','Falhou','Reembolsado')
        )
        and not exists (
          select 1 from shop_share sh join message m on m.id=sh.message_id and m.organization_id=sh.organization_id
          where sh.organization_id=p.organization_id and sh.contact_id=e.contact_id and sh.item_id=e.item
            and sh.sent_at >= ${now}::timestamptz-interval '7 days' and m.status<>'failed'
        )
      order by e.contact_id,e.due,v.last_message_at desc nulls last,v.id,e.item
    )
    select conversation,connection,item,name,title,due::text from visible order by due,conversation limit 5`;

  return rows.map(row => ({
    id: "repurchase:" + row.conversation + ":" + row.item,
    priority: 3,
    title: row.name || "Cliente da loja",
    detail: "Recompra estimada em " + row.due.slice(5).split("-").reverse().join("/") + " · " + row.title,
    href: "/inbox?" + new URLSearchParams({conversation: row.conversation, loja: row.connection}),
    at: zonedWallClockToUtc(row.due, "12:00", timezone)?.getTime() ?? input.now.getTime(),
  }));
}
