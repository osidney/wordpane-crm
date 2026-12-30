import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { decryptSecret, type EncryptedValue } from "@/lib/crypto";
import { getDb } from "@/lib/db";
import { shopCatalogConfig as config, shopCatalogItems as item } from "@/lib/db/shop-catalog-schema";
import { scoped } from "@/lib/db/tenant";
import type { ShopCatalogProduct, ShopCatalogProvider } from "@/lib/shop-catalog";
import { fetchShopCatalog, publicCatalogUrl } from "./catalog-providers";
import { ShopSyncError } from "./http";

const text = z.string().trim().min(1).max(1024).refine(s => !s.includes("\u0000"));
const id = text.refine(value => value.length <= 400);
const url = z.string().max(4096).refine(value => publicCatalogUrl(value) !== null);
const products = z.array(z.object({
  externalId: id, productId: id, title: text, variant: text.nullable(), sku: text.nullable(),
  price: z.number().nonnegative().nullable(), currency: z.string().regex(/^[A-Z]{3}$/).nullable(),
  url, imageUrl: url.nullable(), available: z.boolean().nullable(),
  stock: z.number().nonnegative().nullable().optional(),
})).max(10_000);

export function validateCatalogSnapshot(value: unknown): ShopCatalogProduct[] {
  const result = products.safeParse(value);
  if (!result.success || new Set(result.data.map(p => p.externalId)).size !== result.data.length)
    throw new ShopSyncError("A plataforma retornou produtos inválidos ou repetidos. Confira a integração.");
  return result.data;
}

type Job = {
  organization_id: string;
  connection_id: string;
  started: string;
  provider: ShopCatalogProvider;
  account: string;
  credentials: EncryptedValue;
};

// The background worker claims one due connection across all tenants. Manual
// requests always supply both keys. PostgreSQL coordinates multiple replicas.
export async function claimCatalogSync(force?: { orgId: string; connectionId: string }) {
  const condition = force
    ? scoped(config.organizationId, force.orgId, eq(config.connectionId, force.connectionId))
    : sql`(${config.lastAttemptAt} is null or ${config.lastAttemptAt} < now() - interval '15 minutes')`;
  const [job] = await getDb().execute<Job>(sql`
    with candidate as (
      select ${config.organizationId}, ${config.connectionId}, c.provider, c.account,
        case when c.mode='store' then c.credentials else jsonb_build_object(
          'cipher', credentials_cipher, 'iv', credentials_iv, 'tag', credentials_tag
        ) end as credentials
      from shop_catalog_config
      join shop_order_connection c on c.organization_id=${config.organizationId} and c.id=${config.connectionId}
      join settings_module m on m.organization_id=c.organization_id and m.module='shop_orders'
      where ${config.enabled} and (${config.syncStartedAt} is null or ${config.syncStartedAt} < now()-interval '10 minutes')
        and ((c.mode='store' and c.provider in ('nuvemshop','woocommerce','shopify','mercadolivre'))
          or (c.mode='digital' and c.provider='hotmart' and credentials_cipher is not null))
        and ${condition}
      order by ${config.lastAttemptAt} nulls first, ${config.connectionId}
      limit 1 for update of shop_catalog_config skip locked
    )
    update shop_catalog_config s set sync_started_at=clock_timestamp(), last_attempt_at=now()
      from candidate j where s.organization_id=j.organization_id and s.connection_id=j.connection_id
    returning s.organization_id, s.connection_id, s.sync_started_at::text as started, j.provider, j.account, j.credentials
  `);
  return job;
}

function sameJob(job: Job) {
  return scoped(config.organizationId, job.organization_id,
    eq(config.connectionId, job.connection_id), eq(config.enabled, true),
    sql`${config.syncStartedAt}=${job.started}::timestamptz`,
  );
}

async function publishSnapshot(job: Job, rows: ShopCatalogProduct[]) {
  const org = job.organization_id, connection = job.connection_id;
  await getDb().transaction(async tx => {
    const [active] = await tx.select({ id: config.connectionId }).from(config)
      .where(sameJob(job)).for("update");
    if (!active) return;
    const [module] = await tx.execute(sql`select 1 from settings_module
      where organization_id=${org} and module='shop_orders' for share`);
    if (!module) {
      await tx.update(config).set({ syncStartedAt: null, lastAttemptAt: null }).where(sameJob(job));
      return;
    }

    // No locks during remote calls. Update only changed rows. Absent entries
    // keep their IDs and references, even if a later snapshot restores them.
    await tx.execute(sql`
      with incoming as materialized (
        select data->>'externalId' as external_id, data
          from jsonb_array_elements(${JSON.stringify(rows)}::text::jsonb) as products(data)
      ), upserted as (
        insert into shop_catalog_item (organization_id, connection_id, external_id, data)
          select ${org}, ${connection}::uuid, external_id, data from incoming
        on conflict (organization_id, connection_id, external_id)
          do update set active=true, data=excluded.data
          where not shop_catalog_item.active or shop_catalog_item.data is distinct from excluded.data
      )
      update shop_catalog_item set active=false
        where ${scoped(item.organizationId, org, eq(item.connectionId, connection), eq(item.active, true))}
          and not exists(select 1 from incoming where incoming.external_id=${item.externalId})
    `);
    await tx.update(config).set({
      syncStartedAt: null, lastSync: sql`now()`, syncError: null, itemCount: rows.length,
    }).where(sameJob(job));
  });
}

export async function runCatalogSync(job: Job) {
  try {
    const credentials = z.object({
      token: z.string().min(1), secret: z.string().optional(),
    }).parse(JSON.parse(decryptSecret(job.credentials)));
    const products = await fetchShopCatalog({ provider: job.provider, account: job.account, credentials });
    await publishSnapshot(job, validateCatalogSnapshot(products));
  } catch (e) {
    const message = e instanceof ShopSyncError ? e.message : "Não foi possível atualizar o catálogo desta loja.";
    await getDb().update(config).set({ syncStartedAt: null, syncError: message }).where(sameJob(job));
  }
}

export async function syncNextCatalog() {
  const job = await claimCatalogSync();
  if (job) await runCatalogSync(job);
}
