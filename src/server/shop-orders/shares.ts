import { includesShopUrl } from "@/lib/shop-assistance";
import { publicCatalogUrl } from "./catalog-providers/common";
import { getSql } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { getCatalogItem } from "./catalog";
import { isUazGroup } from "@/lib/uaz-account";

import { shopOrdersEnabled } from "./service";
import type { SessionContext } from "@/lib/auth/session";
import { canUseModule } from "@/lib/auth/crm-access";
import { canReadConversation } from "@/server/access/scope";

export async function storePerson(
  session: SessionContext,
  conversation: string,
  write = false,
) {
  const org = session.organizationId;
  if (
    !canUseModule(session, "inbox", write) ||
    !(await canReadConversation(session, conversation)) ||
    !(await shopOrdersEnabled(org))
  )
    return null;
  const { getConversation } = await import("@/server/inbox/queries");
  const row = await getConversation(org, conversation);
  return row &&
    !row.conversation.isTest &&
    !row.contact.archivedAt &&
    !isUazGroup(row.contact.waIdentity)
    ? row.contact.id
    : null;
}

export function safeShopTarget(value: string) {
  return !!publicCatalogUrl(value);
}
export function shareAddress(
  provider: string,
  target: string,
  key: string,
  base: string,
) {
  if (!safeShopTarget(target)) return null;
  if (provider === "mercadolivre") return target;
  const root = new URL(base);
  if (
    root.protocol !== "https:" &&
    !["127.0.0.1", "localhost", "[::1]"].includes(root.hostname)
  )
    return target;
  return new URL("/loja/p/" + key, root.origin).href;
}

export async function prepareShopShare(
  org: string,
  user: string | null,
  conversation: string,
  contact: string,
  itemId: string,
  expected?: { url: string; price: number | null; currency: string | null },
) {
  const pg = getSql(),
    item = await getCatalogItem(org, itemId, { aiOnly: user === null });
  if (!item || !safeShopTarget(item.url)) return null;
  if (
    expected &&
    (item.url !== expected.url ||
      item.price !== expected.price ||
      item.currency !== expected.currency ||
      item.available !== true)
  )
    return null;
  const [share] = await pg<
    { id: string; public_key: string }[]
  >`insert into shop_share
  (organization_id,user_id,conversation_id,contact_id,item_id,title,target,price,currency,ai)
  select ${org},${user},v.id,c.id,${itemId},${[item.title, item.variant].filter(Boolean).join(" · ")},${item.url},${item.price},${item.currency},${user === null}
  from conversation v join contact c on c.organization_id=v.organization_id and c.id=v.contact_id
  where v.organization_id=${org} and v.id=${conversation} and c.id=${contact} and c.archived_at is null and not v.is_test
  returning id,public_key`;
  if (!share) return null;
  return {
    shareId: share.id,
    url: shareAddress(
      item.provider,
      item.url,
      share.public_key,
      getEnv().APP_BASE_URL,
    )!,
  };
}

export async function claimShopShare(
  org: string,
  user: string | null,
  conversation: string,
  shareId: string,
  text: string,
) {
  const pg = getSql();
  const [row] = await pg<
    { target: string; provider: string; public_key: string }[]
  >`select s.target,s.public_key,v.provider from shop_share s
   join shop_catalog_visible v on v.organization_id=s.organization_id and v.id=s.item_id
   where s.organization_id=${org} and s.id=${shareId} and s.conversation_id=${conversation}
    and s.user_id is not distinct from ${user} and s.ai=${user === null} and s.sent_at is null`;
  if (!row) return false;
  const url = shareAddress(
    row.provider,
    row.target,
    row.public_key,
    getEnv().APP_BASE_URL,
  );
  if (!url || !includesShopUrl(text, url)) return false;
  const prefix = new URL(getEnv().APP_BASE_URL).origin + "/loja/p/";
  if (text.split(prefix).length - 1 !== (url.startsWith(prefix) ? 1 : 0))
    return false;
  const updated =
    await pg`update shop_share s set claimed_at=now() from shop_catalog_visible v,conversation cv,contact c
   where s.organization_id=${org} and s.id=${shareId} and s.conversation_id=${conversation}
    and cv.organization_id=s.organization_id and cv.id=s.conversation_id and cv.contact_id=s.contact_id and not cv.is_test
    and c.organization_id=cv.organization_id and c.id=cv.contact_id and c.archived_at is null
    and v.organization_id=s.organization_id and v.id=s.item_id and v.available is distinct from false
    and (not s.ai or (v.ai_enabled and v.available is true and cv.ai_enabled and not cv.crm_confidential)) and v.data->>'url'=s.target
    and (v.data->>'price')::numeric is not distinct from s.price and v.data->>'currency' is not distinct from s.currency
    and s.created_at>now()-interval '1 hour' and s.claimed_at is null and s.sent_at is null returning s.id`;
  return updated.length === 1;
}
// Only release a reservation after a definitive channel rejection, never on an ambiguous timeout.
export async function releaseShopShare(
  org: string,
  conversation: string,
  id: string,
) {
  await getSql()`update shop_share set claimed_at=null where organization_id=${org} and conversation_id=${conversation} and id=${id}
   and sent_at is null and message_id is null and not ai`;
}
export async function completeShopShare(
  org: string,
  conversation: string,
  id: string,
  message: string,
) {
  const result =
    await getSql()`update shop_share s set message_id=m.id,sent_at=now() from message m where s.organization_id=${org} and s.id=${id}
  and s.conversation_id=${conversation} and s.claimed_at is not null and s.sent_at is null
  and m.organization_id=s.organization_id and m.conversation_id=s.conversation_id and m.id=${message} and m.direction='out' and m.status<>'failed'
  returning s.id`;
  return result.length === 1;
}

export async function visitShopLink(key: string, count: boolean) {
  const pg = getSql();
  // The unguessable public key is the only entry point here. Never accept a caller-provided destination.
  const [record] = await pg<
    { id: string; organization_id: string; target: string }[]
  >`select s.organization_id,s.id,s.target from shop_share s
    join shop_catalog_item i on i.organization_id=s.organization_id and i.id=s.item_id
    join shop_catalog_config cfg on cfg.organization_id=i.organization_id and cfg.connection_id=i.connection_id
    join settings_module m on m.organization_id=s.organization_id and m.module='shop_orders'
    join message msg on msg.id=s.message_id and msg.organization_id=s.organization_id and msg.status<>'failed'
    where s.public_key=${key} and s.sent_at is not null and cfg.enabled and i.active and i.data->>'url'=s.target`;
  if (!record || !safeShopTarget(record.target)) return null;
  if (count)
    await pg`update shop_share set first_click=now() where organization_id=${record.organization_id} and id=${record.id} and first_click is null`;
  return record.target;
}
