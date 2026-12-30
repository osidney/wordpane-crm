import { sql } from "drizzle-orm";
import {
  boolean, check, foreignKey, integer, jsonb, pgTable, pgView, primaryKey, text, timestamp, unique, uuid,
} from "drizzle-orm/pg-core";
import type { ShopCatalogProduct, ShopCatalogProvider } from "@/lib/shop-catalog";

const date = (name: string) => timestamp(name, { withTimezone: true, precision: 3 });
const scope = () => ({
  organizationId: text("organization_id").notNull(),
  connectionId: uuid("connection_id").notNull(),
});

// The existing table is managed by migrations 0126–0128.
const connection = pgTable("shop_order_connection", {
  organizationId: text("organization_id").notNull(),
  id: uuid("id").notNull(),
});

export const shopCatalogConfig = pgTable("shop_catalog_config", {
  ...scope(),
  enabled: boolean("enabled").default(false).notNull(),
  aiEnabled: boolean("ai_enabled").default(false).notNull(),
  credentialsCipher: text("credentials_cipher"),
  credentialsIv: text("credentials_iv"),
  credentialsTag: text("credentials_tag"),
  lastSync: date("last_sync"),
  lastAttemptAt: date("last_attempt_at"),
  syncStartedAt: date("sync_started_at"),
  syncError: text("sync_error"),
  itemCount: integer("item_count").default(0).notNull(),
}, t => [
  primaryKey({ columns: [t.organizationId, t.connectionId] }),
  foreignKey({
    name: "shop_catalog_connection_fk",
    columns: [t.organizationId, t.connectionId],
    foreignColumns: [connection.organizationId, connection.id],
  }).onDelete("cascade"),
  check("shop_catalog_ai_requires_enabled", sql`not ${t.aiEnabled} or ${t.enabled}`),
  check("shop_catalog_complete_credentials",
    sql`num_nonnulls(${t.credentialsCipher}, ${t.credentialsIv}, ${t.credentialsTag}) in (0,3)`),
]);

export const shopCatalogItems = pgTable("shop_catalog_item", {
  ...scope(),
  id: uuid("id").defaultRandom().notNull(),
  externalId: text("external_id").notNull(),
  data: jsonb("data").$type<ShopCatalogProduct>().notNull(),
  active: boolean("active").default(true).notNull(),
}, t => [
  primaryKey({ columns: [t.organizationId, t.id] }),
  unique("shop_catalog_external_id").on(t.organizationId, t.connectionId, t.externalId),
  foreignKey({
    name: "shop_catalog_config_fk",
    columns: [t.organizationId, t.connectionId],
    foreignColumns: [shopCatalogConfig.organizationId, shopCatalogConfig.connectionId],
  }).onDelete("cascade"),
]);

// One visibility rule for the inbox, saved items, tracked links and AI.
export const shopCatalogVisible = pgView("shop_catalog_visible", {
  ...scope(),
  id: uuid("id").notNull(),
  externalId: text("external_id").notNull(),
  data: jsonb("data").$type<ShopCatalogProduct>().notNull(),
  syncedAt: date("synced_at").notNull(),
  name: text("name").notNull(),
  provider: text("provider").$type<ShopCatalogProvider>().notNull(),
  digital: boolean("digital").notNull(),
  aiEnabled: boolean("ai_enabled").notNull(),
  available: boolean("available"),
}).as(sql`
  select i.organization_id, i.connection_id, i.id, i.external_id, i.data,
         s.last_sync as synced_at, c.name, c.provider, c.mode = 'digital' as digital,
         s.ai_enabled, (i.data->>'available')::boolean as available
    from shop_catalog_item i
    join shop_catalog_config s using (organization_id, connection_id)
    join shop_order_connection c on c.organization_id = i.organization_id and c.id = i.connection_id
    join settings_module m on m.organization_id = i.organization_id and m.module = 'shop_orders'
   where i.active and s.enabled and s.last_sync > now() - interval '1 hour'
     and ((c.mode = 'store' and c.provider in ('woocommerce','nuvemshop','shopify','mercadolivre'))
       or (c.mode = 'digital' and c.provider = 'hotmart' and s.credentials_cipher is not null))
`);
