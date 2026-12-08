import { decryptSecret, encryptSecret, type EncryptedValue } from "@/lib/crypto";
import { getSql } from "@/lib/db";
import { allShopProviders, type DigitalShopProvider, type ShopOrder, type ShopOrderCard, type ShopOrderQuery, type ShopProvider } from "@/lib/shop-orders";
import { pullShopOrders, type Credentials } from "./providers";
import { ShopSyncError } from "./http";

export async function shopOrdersEnabled(org: string) {
  const [row] = await getSql()`select 1 from settings_module where organization_id=${org} and module='shop_orders'`;
  return Boolean(row);
}

export function listShopConnections(org: string) {
  return getSql()<{
    id: string; provider: ShopProvider; name: string; account: string;
    last_sync: string | null; sync_error: string | null;
  }[]>`select id, provider, name, account, last_sync::text, sync_error
    from shop_order_connection where organization_id=${org} and mode='store' order by name, id`;
}

export async function saveShopConnection(org: string, input: {
  provider: ShopProvider; name: string; account: string; credentials: Credentials;
}) {
  const encrypted = JSON.stringify(encryptSecret(JSON.stringify(input.credentials)));
  await getSql()`insert into shop_order_connection(organization_id, provider, name, account, credentials)
    values(${org},${input.provider},${input.name},${input.account},${encrypted}::jsonb)
    on conflict (organization_id, provider, account) do update set
    name=excluded.name, credentials=excluded.credentials, sync_started_at=null, sync_error=null, last_sync=null`;
}

type SyncJob = {id:string; organization_id:string; provider:ShopProvider; account:string;
  credentials:EncryptedValue; last_sync:string|null; sync_started_at:string};

async function saveOrders(job: SyncJob, orders: ShopOrder[]) {
  const sql = getSql();
  await sql.begin(async tx => {
    const [valid] = await tx`select id from shop_order_connection where organization_id=${job.organization_id} and id=${job.id}
      and sync_started_at=${job.sync_started_at}::timestamptz for update`;
    if (!valid) return;
    for (const {phone, updatedAt, ...data} of orders) {
      const variants = phone ? [phone, ...(phone.startsWith("55") && [12,13].includes(phone.length) ? [phone.slice(2)] : [])] : [];
      const existing = variants.length ? await tx<{id:string}[]>`select id from contact
        where organization_id=${job.organization_id} and regexp_replace(phone,'[^0-9]','','g')=any(${variants}::text[])
        limit 2` : [];
      const contact = existing.length === 1 ? existing[0]!.id : null;
      await tx`insert into shop_order(organization_id,connection_id, external_id,number,contact_id,placed_at,updated_at,data)
        values(${job.organization_id},${job.id},${data.externalId},${data.number},${contact},${data.placedAt}::timestamptz,
          coalesce(${updatedAt}::timestamptz,now()),${JSON.stringify(data)}::jsonb)
        on conflict(connection_id,external_id) do update set number=excluded.number,
          placed_at=coalesce(excluded.placed_at,shop_order.placed_at), updated_at=excluded.updated_at,
          contact_id=coalesce(shop_order.contact_id,excluded.contact_id), data=excluded.data
        where shop_order.updated_at <= excluded.updated_at`;
    }
  });
}

export async function syncShopOrders(org?: string, id?: string): Promise<boolean> {
  const sql = getSql();
  const forced = org !== undefined && id !== undefined;
  const [job] = await sql<SyncJob[]>`with candidate as (
    select c.id from shop_order_connection c
    join settings_module m on m.organization_id=c.organization_id and m.module='shop_orders'
    where c.mode='store' and (c.sync_started_at is null or c.sync_started_at < now()-interval '15 minutes')
    and (${forced}::boolean and c.organization_id=${org ?? ""} and c.id::text=${id ?? ""}
      or not ${forced}::boolean and (c.last_sync is null or c.last_sync < now()-interval '10 minutes')
      and (c.sync_error is null or c.last_attempt_at < now()-interval '30 minutes'))
    order by c.last_sync nulls first, c.id limit 1 for update of c skip locked
  ) update shop_order_connection c
    set sync_started_at=date_trunc('milliseconds',clock_timestamp()), last_attempt_at=now()
    from candidate where c.id=candidate.id returning c.id,c.organization_id,c.provider,c.account,c.credentials,
      c.last_sync::text,c.sync_started_at::text`;
  if (!job) return false;
  try {
    const credentials = JSON.parse(decryptSecret(job.credentials)) as Credentials;
    const since = new Date(Math.max(Date.now()-7*86400000,(job.last_sync ? new Date(job.last_sync).getTime() : 0)-900000));
    for await (const orders of pullShopOrders({...job, credentials}, since)) await saveOrders(job,orders);
    await sql`update shop_order_connection set last_sync=${job.sync_started_at}::timestamptz, sync_started_at=null, sync_error=null
      where id=${job.id} and sync_started_at=${job.sync_started_at}::timestamptz`;
  } catch (e) {
    const message = e instanceof ShopSyncError ? e.message : "Não foi possível consultar os pedidos desta loja.";
    await sql`update shop_order_connection set sync_error=${message}, sync_started_at=null
      where id=${job.id} and sync_started_at=${job.sync_started_at}::timestamptz`;
    if (forced) throw new ShopSyncError(message);
  }
  return true;
}

const orderPageSize = 20;

export async function contactShopOrders(org: string, contact: string, filters: ShopOrderQuery) {
  const sql = getSql();
  const data = await sql<{
    data:Omit<ShopOrder,"phone"|"updatedAt"> & {access?:string|null}; id:string; provider:ShopProvider|DigitalShopProvider; name:string; last_sync:string|null;
    mode:string; subscription:string|null; renewal:string|null;
  }[]>`select o.data,c.id,c.provider,c.name,c.last_sync::text,c.mode,s.status as subscription,s.renewal_at::text as renewal
    from shop_order o join shop_order_connection c on c.id=o.connection_id and c.organization_id=o.organization_id
    left join shop_digital_subscription s on s.organization_id=o.organization_id and s.connection_id=o.connection_id and s.external_id=o.digital_subscription_id
    where o.organization_id=${org} and o.contact_id=${contact}
      ${filters.connection ? sql`and c.id=${filters.connection}` : sql``}
      ${filters.kind !== "all" ? sql`and c.mode=${filters.kind}` : sql``}
      ${filters.query ? sql`and (
        strpos(lower(concat_ws(' ',o.number,c.name,c.provider,o.data->>'status',o.data->>'payment',
          o.data->>'shipping',o.data->>'access',s.status)),lower(${filters.query}))>0
        or exists(select 1 from jsonb_array_elements(o.data->'items') item where
          strpos(lower(item->>'name'),lower(${filters.query}))>0)
        or exists(select 1 from jsonb_array_elements(o.data->'tracking') entry where
          strpos(lower(entry->>'code'),lower(${filters.query}))>0)
      )` : sql``}
    order by o.placed_at desc nulls last,o.external_id,c.id
    limit ${orderPageSize + 1} offset ${(filters.page - 1) * orderPageSize}`;
  const orders: ShopOrderCard[] = data.slice(0, orderPageSize).map(row => ({
    ...row.data, connectionId:row.id, platform:allShopProviders[row.provider].name, store:row.name,
    ...(row.mode==="digital"?{digital:true,subscription:row.subscription,renewalAt:row.renewal?new Date(row.renewal).toISOString():null}:{}),
    syncedAt:row.last_sync ? new Date(row.last_sync).toISOString() : null,
  }));
  return { orders, hasMore: data.length > orderPageSize };
}

export async function contactShopConnections(org: string, contact: string) {
  const rows = await getSql()<{id:string;name:string;provider:keyof typeof allShopProviders}[]>`
    select c.id,c.name,c.provider from shop_order_connection c
    where c.organization_id=${org} and exists (
      select 1 from shop_order o where o.organization_id=c.organization_id and o.connection_id=c.id and o.contact_id=${contact}
    ) order by c.name,c.id`;
  return rows.map(({id,name,provider}) => ({id,name,platform:allShopProviders[provider].name}));
}

export async function linkShopOrder(org:string, contact:string, connection:string, number:string) {
  const sql=getSql();
  const [row] = await sql`with matches as (
    select external_id from shop_order where organization_id=${org} and connection_id=${connection} and number=${number} limit 2
  ) update shop_order set contact_id=${contact},digital_link_manual=true
    where organization_id=${org} and connection_id=${connection} and external_id=(select min(external_id) from matches)
      and (contact_id is null or contact_id=${contact}) and (select count(*) from matches)=1 returning external_id`;
  return !!row;
}

export function listLinkableShops(org:string) {
  return getSql()<{id:string;name:string}[]>`select id,name from shop_order_connection where organization_id=${org} order by name,id`;
}
