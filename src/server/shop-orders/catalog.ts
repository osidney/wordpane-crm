import { eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { shopCatalogVisible as item } from "@/lib/db/shop-catalog-schema";
import { scoped } from "@/lib/db/tenant";
import { allShopProviders } from "@/lib/shop-orders";
import type { ShopCatalogItem, ShopCatalogConnection } from "@/lib/shop-catalog";

export type CatalogFilters = {
  q?: string;
  connectionId?: string;
  digital?: boolean;
  ids?: string[];
  limit?: number;
  offset?: number;
  aiOnly?: boolean;
};

export async function listCatalog(orgId: string, options: CatalogFilters = {}): Promise<ShopCatalogItem[]> {
  if (options.ids?.length === 0) return [];
  const search = options.q?.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const data = item.data;
  const rows = await getDb().select().from(item).where(scoped(item.organizationId, orgId,
    options.connectionId ? eq(item.connectionId, options.connectionId) : undefined,
    options.digital === undefined ? undefined : eq(item.digital, options.digital),
    options.ids ? inArray(item.id, options.ids) : undefined,
    options.aiOnly ? sql`${item.aiEnabled} and ${item.available} is distinct from false` : undefined,
    search ? sql`strpos(translate(lower(concat_ws(' ', ${item.name}, ${item.provider},
      ${data}->>'title', ${data}->>'variant', ${data}->>'sku', ${data}->>'productId', ${item.externalId})),
      'áàãâäéèêëíìîïóòôõöúùûüç', 'aaaaaeeeeiiiiooooouuuuc'), ${search}) > 0` : undefined,
  )).orderBy(sql`lower(${data}->>'title')`, item.connectionId, sql`${data}->>'productId'`,
    sql`${data}->>'variant'`, item.id)
    .limit(Math.min(201, Math.max(1, options.limit ?? 24))).offset(Math.max(0, options.offset ?? 0));

  return rows.map(row => ({
    ...row.data, id: row.id, connectionId: row.connectionId, store: row.name, provider: row.provider,
    platform: allShopProviders[row.provider].name, digital: row.digital, syncedAt: row.syncedAt.toISOString(),
  }));
}

export async function getCatalogItem(orgId: string, id: string, options: {aiOnly?: boolean} = {}) {
  const [row] = await listCatalog(orgId, { ids: [id], limit: 1, aiOnly: options.aiOnly });
  return row && row.available !== false ? row : null;
}

export async function listCatalogConnections(orgId: string, options: {aiOnly?: boolean} = {}): Promise<ShopCatalogConnection[]> {
  const rows = await getDb().selectDistinct({
    id: item.connectionId, name: item.name, provider: item.provider, digital: item.digital,
  }).from(item).where(scoped(item.organizationId, orgId,
    options.aiOnly ? sql`${item.aiEnabled} and ${item.available} is distinct from false` : undefined,
  )).orderBy(item.name, item.connectionId);
  return rows.map(row => ({ ...row, platform: allShopProviders[row.provider].name }));
}
