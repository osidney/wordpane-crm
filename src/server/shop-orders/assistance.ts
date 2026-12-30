import { getSql } from "@/lib/db";
import { canUseModule } from "@/lib/auth/crm-access";
import { canManageCatalog } from "./catalog-settings";
import type { SessionContext } from "@/lib/auth/session";
import { apiError } from "@/lib/api";
import { allShopProviders, type ShopOrderCard } from "@/lib/shop-orders";
import { hotmartPurchases, type ShopCatalogView } from "@/lib/shop-assistance";
import type {
  ShopCatalogProvider,
  ShopCatalogProduct,
} from "@/lib/shop-catalog";
import { listCatalogConnections } from "./catalog";
import { canReadContact, nativeVisibility } from "@/server/access/scope";
import { getBranding } from "@/server/branding";
import { createPipelineDeal } from "@/server/leads/create";

export type ShopFilters = {
  query: string;
  connection?: string;
  provider?: ShopCatalogProvider;
  kind: "store" | "digital";
  sort: "all" | "favorites" | "popular";
  page: number;
};

export async function resolveOrderProducts(
  org: string,
  orders: ShopOrderCard[],
) {
  const pg = getSql();
  const refs = orders.flatMap((o) =>
    o.items.flatMap((item) =>
      item.productId
        ? [
            {
              connection: o.connectionId,
              product: item.productId,
              sku: item.catalogId ?? "",
            },
          ]
        : [],
    ),
  );
  if (!refs.length) return;
  const rows = await pg<
    { connection: string; product: string; sku: string; id: string }[]
  >`
 with refs as (select distinct * from jsonb_to_recordset(${JSON.stringify(refs)}::text::jsonb) as x(connection text,product text,sku text))
 select r.connection,r.product,r.sku,min(v.id::text) id
 from refs r join shop_catalog_visible v on v.connection_id=r.connection::uuid
 and v.data->>'productId'=r.product and (r.sku='' or v.external_id=r.sku)
 where v.organization_id=${org} and v.available is distinct from false group by 1,2,3 having count(*)=1`;
  const byKey = new Map(
    rows.map((row) => [
      JSON.stringify([row.connection, row.product, row.sku]),
      row.id,
    ]),
  );
  for (const o of orders)
    for (const item of o.items)
      if (item.productId)
        item.itemId = byKey.get(
          JSON.stringify([
            o.connectionId,
            item.productId,
            item.catalogId ?? "",
          ]),
        );
}

async function openDeals(org: string, contact: string) {
  return [
    ...(await getSql()<{ id: string; title: string }[]>`select l.id,
  coalesce(nullif(l.deal_title,''),nullif(l.service_name,''),'Negociação principal') || ' · ' || s.name title
  from lead l join pipeline_stage s on s.organization_id=l.organization_id and s.id=l.stage_id
  where l.organization_id=${org} and l.contact_id=${contact} and l.removed_from_funnel_at is null and s.kind='open'
  order by l.is_primary desc,l.last_activity_at desc nulls last,l.id`),
  ];
}

export async function shopDesk(
  session: SessionContext,
  conversation: string,
  contact: string,
  f: ShopFilters,
): Promise<ShopCatalogView> {
  const pg = getSql(),
    org = session.organizationId;
  const canLink =
    canUseModule(session, "pipeline", true) &&
    canUseModule(session, "inbox", true) &&
    (await canReadContact(session, contact));
  const canManage = canManageCatalog(session);
  const limit = 24,
    term = f.query.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  type Result = {
    id: string;
    connection_id: string;
    provider: ShopCatalogProvider;
    name: string;
    digital: boolean;
    data: ShopCatalogProduct;
    synced_at: Date;
    favorite: boolean;
    sends: number;
    purchased: boolean;
    guide: boolean;
  };
  const [connections, rows, deals, [last]] = await Promise.all([
    listCatalogConnections(org),
    pg<Result[]>`with popular as (
   select sh.item_id,count(*)::int sends from shop_share sh join conversation c on c.organization_id=sh.organization_id and c.id=sh.conversation_id
   join message m on m.organization_id=sh.organization_id and m.id=sh.message_id and m.status<>'failed'
   where sh.organization_id=${org} and sh.sent_at>=now()-interval '90 days' ${nativeVisibility(pg, session, "c")} group by sh.item_id
   ), recent as (
    select v.*,coalesce(p.sends,0) sends,fav.item_id is not null favorite
    from shop_catalog_visible v left join popular p on p.item_id=v.id
    left join shop_favorite fav on fav.organization_id=v.organization_id and fav.item_id=v.id and fav.user_id=${session.userId}
    where v.organization_id=${org} and v.digital=${f.kind === "digital"}
    ${f.provider ? pg`and v.provider=${f.provider}` : pg``}
    ${f.connection ? pg`and v.connection_id=${f.connection}` : pg``}
    ${f.sort === "favorites" ? pg`and fav.item_id is not null` : pg``}
    ${
      term
        ? pg`and strpos(translate(lower(concat_ws(' ',v.name,v.provider,case when v.provider='mercadolivre' then 'Mercado Livre' end,v.data->>'title',v.data->>'sku',v.data->>'variant',v.external_id)),
     'áàãâäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),${term})>0`
        : pg``
    }
    order by ${f.sort === "popular" ? pg`sends desc nulls last,` : pg``}lower(v.data->>'title'),v.connection_id,v.data->>'productId',v.data->>'variant',v.id
    limit ${limit + 1} offset ${limit * (f.page - 1)}
   ) select r.*,owned.purchased,owned.guide from recent r left join lateral (
    select true purchased, coalesce(o.data->>'access','Liberado')='Liberado' as guide
    from shop_order o where o.organization_id=${org} and o.connection_id=r.connection_id and o.contact_id=${contact}
    and o.data->>'payment'='Pago' and coalesce(o.data->>'status','') not in ('Cancelado','Reembolsado','Estornado','Falhou','Parcialmente reembolsado','Em contestação')
    and exists(select 1 from jsonb_array_elements(o.data->'items') line
      where line->>'productId'=r.data->>'productId' or (line->>'productId' is null and lower(line->>'name')=lower(r.data->>'title')))
    order by o.placed_at desc nulls last,o.updated_at desc limit 1
   ) owned on true order by ${f.sort === "popular" ? pg`r.sends desc,` : pg``}lower(r.data->>'title'),r.connection_id,r.data->>'productId',r.data->>'variant',r.id`,
    canLink ? openDeals(org, contact) : [],
    pg<
      { id: string; title: string; lead_id: string | null }[]
    >`select sh.id,sh.title,sh.lead_id from shop_share sh
      join message m on m.organization_id=sh.organization_id and m.id=sh.message_id and m.status<>'failed'
      where sh.organization_id=${org} and sh.conversation_id=${conversation} and sh.contact_id=${contact}
      and sh.sent_at is not null order by sh.sent_at desc limit 1`,
  ]);
  return {
    connections,
    canLink,
    canManage,
    deals,
    hasMore: rows.length > limit,
    lastShare: last
      ? {
          id: last.id,
          title: last.title,
          leadId: canLink ? last.lead_id : null,
          leadTitle: deals.find((d) => d.id === last.lead_id)?.title ?? null,
        }
      : null,
    items: rows
      .slice(0, limit)
      .map((r) => ({
        ...r.data,
        id: r.id,
        connectionId: r.connection_id,
        provider: r.provider,
        platform: allShopProviders[r.provider].name,
        digital: r.digital,
        store: r.name,
        syncedAt: new Date(r.synced_at).toISOString(),
        sends: r.sends,
        favorite: r.favorite,
        purchased: !!r.purchased,
        accessUrl:
          r.provider === "hotmart" && r.guide ? hotmartPurchases : null,
      })),
  };
}

export async function toggleFavorite(
  session: SessionContext,
  id: string,
  favorite: boolean,
) {
  const org = session.organizationId,
    user = session.userId,
    pg = getSql();
  if (!favorite)
    await pg`delete from shop_favorite where organization_id=${org} and user_id=${user} and item_id=${id}`;
  else {
    const rows =
      await pg`insert into shop_favorite(organization_id,user_id,item_id)
    select organization_id,${user},id from shop_catalog_visible where organization_id=${org} and id=${id}
    on conflict do nothing returning item_id`;
    if (
      !rows.length &&
      !(
        await pg`select 1 from shop_favorite where organization_id=${org} and user_id=${user} and item_id=${id}`
      ).length
    )
      return apiError(404, "not_found", "Produto indisponível.");
  }
  return Response.json({ favorite });
}

export async function linkShopDeal(
  session: SessionContext,
  conversation: string,
  contact: string,
  id: string,
  requested: string | null,
) {
  const pg = getSql(),
    org = session.organizationId;
  if (
    !canUseModule(session, "pipeline", true) ||
    !(await canReadContact(session, contact))
  )
    return apiError(403, "denied", "Sem permissão para alterar o funil.");
  const [share] =
    await pg`select sh.title, sh.price,sh.currency from shop_share sh join message m on m.organization_id=sh.organization_id
    and m.id=sh.message_id and m.status<>'failed' where sh.organization_id=${org} and sh.conversation_id=${conversation}
    and sh.id=${id} and sh.contact_id=${contact} and sh.sent_at is not null`;
  if (!share) return apiError(404, "not_found", "Envio não encontrado.");
  let deal = requested;
  if (!deal) {
    const [stage] =
      await pg`select s.id,s.funnel_id from pipeline_stage s join sales_funnel f on f.organization_id=s.organization_id and f.id=s.funnel_id
    where s.organization_id=${org} and s.kind='open' and f.is_default order by s.position,s.id limit 1`;
    if (!stage)
      return apiError(409, "stage", "Defina uma etapa aberta no funil padrão.");
    const cents = Math.round(Number(share.price) * 100),
      title = String(share.title).slice(0, 120);
    const currency = (await getBranding(org)).currency;
    const created = await createPipelineDeal(session, {
      funnelId: stage.funnel_id,
      stageId: stage.id,
      contactId: contact,
      serviceName: title,
      dealTitle: title,
      dealRequestId: id,
      dealOwnerId: null,
      dealCycle: "once",
      amountCents:
        share.price != null &&
        share.currency === currency &&
        cents >= 0 &&
        cents <= 2147483647
          ? cents
          : null,
    });
    if (!created.ok) return created;
    deal = (await created.json()).id;
  }
  const [linked] = await pg`with upd as (
   update shop_share sh set lead_id=l.id from lead l join pipeline_stage st on st.organization_id=l.organization_id and st.id=l.stage_id
   where sh.id=${id} and sh.organization_id=${org} and sh.conversation_id=${conversation} and sh.contact_id=${contact}
     and sh.sent_at is not null and l.organization_id=sh.organization_id and l.contact_id=sh.contact_id and l.id=${deal}
     and l.removed_from_funnel_at is null and st.kind='open' and sh.lead_id is distinct from l.id returning sh.lead_id,sh.title
   ) insert into lead_activity(id,lead_id,actor_id,kind,body)
    select gen_random_uuid()::text,lead_id,${session.userId},'note','Produto enviado na conversa · '||title from upd returning lead_id`;
  if (!linked && !(await openDeals(org, contact)).some((d) => d.id === deal))
    return apiError(
      409,
      "deal",
      "Escolha uma negociação aberta deste contato.",
    );
  return Response.json({ leadId: deal });
}
