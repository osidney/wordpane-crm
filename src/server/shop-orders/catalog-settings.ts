import { and, eq, sql } from "drizzle-orm";
import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { z } from "zod";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { SessionContext } from "@/lib/auth/session";
import { encryptSecret } from "@/lib/crypto";
import { getDb } from "@/lib/db";
import { shopCatalogConfig as config } from "@/lib/db/shop-catalog-schema";
import { scoped } from "@/lib/db/tenant";
import type { ShopCatalogProvider, ShopCatalogSettings } from "@/lib/shop-catalog";
import { allShopProviders } from "@/lib/shop-orders";
import { ShopSyncError } from "./http";

// Only project the public columns of the legacy order connection.
const store = pgTable("shop_order_connection", {
  organizationId: text("organization_id").notNull(),
  id: uuid("id").notNull(),
  name: text("name").notNull(),
  provider: text("provider").$type<ShopCatalogProvider>().notNull(),
  mode: text("mode").notNull(),
  lastSync: timestamp("last_sync", { withTimezone: true }),
  syncError: text("sync_error"),
});

const eligible = sql`(
    (${store.mode}='store' and ${store.provider} in ('nuvemshop','woocommerce','shopify','mercadolivre'))
    or (${store.mode}='digital' and ${store.provider}='hotmart')
  ) and exists(select 1 from settings_module m where m.organization_id=${store.organizationId} and m.module='shop_orders')`;
const byConnection = and(eq(config.organizationId, store.organizationId), eq(config.connectionId, store.id));

export function canManageCatalog(actor: SessionContext) {
  return canConfigure(actor.role) && canUseModule(actor, "settings", true) &&
    canUseModule(actor, "inbox", true) && !needsConversationFilter(actor);
}

export const catalogSettingsInput = z.strictObject({
  connectionId: z.uuid(),
  enabled: z.boolean(),
  aiEnabled: z.boolean().optional(),
  credentials: z.strictObject({
    clientId: z.string().trim().min(1).max(1024),
    clientSecret: z.string().trim().min(1).max(3000),
  }).optional(),
}).refine(value => value.enabled || (!value.aiEnabled && !value.credentials), {
  message: "Ative o catálogo para usar credenciais ou permitir sugestões.",
});

export async function listCatalogSettings(orgId: string): Promise<ShopCatalogSettings[]> {
  const rows = await getDb().select({
    id: store.id, name: store.name, provider: store.provider,
    ordersLastSync: store.lastSync, ordersError: store.syncError,
    enabled: config.enabled, aiEnabled: config.aiEnabled, lastSync: config.lastSync,
    count: config.itemCount, error: config.syncError,
    hasCredentials: sql<boolean>`${store.mode}='store' or ${config.credentialsCipher} is not null`,
    fresh: sql<boolean>`${config.lastSync} > now() - interval '1 hour'`,
    syncing: sql<boolean>`${config.lastAttemptAt} is null or ${config.syncStartedAt} > now() - interval '10 minutes'`,
  }).from(store).leftJoin(config, byConnection)
    .where(scoped(store.organizationId, orgId, eligible)).orderBy(store.name, store.id);

  return rows.map(({ ordersLastSync, lastSync, ...row }) => ({
    ...row, platform: allShopProviders[row.provider].name, digital: row.provider === "hotmart",
    enabled: !!row.enabled, aiEnabled: !!row.aiEnabled, count: row.count ?? 0,
    ordersSyncedAt: ordersLastSync?.toISOString() ?? null,
    syncedAt: lastSync?.toISOString() ?? null,
    fresh: !!row.enabled && !!row.fresh, syncing: !!row.enabled && !!row.syncing,
  }));
}

export async function saveCatalogSettings(orgId: string, input: z.infer<typeof catalogSettingsInput>) {
  const { connectionId, enabled, credentials } = input;
  return getDb().transaction(async tx => {
    const [row] = await tx.select({
      provider: store.provider, enabled: config.enabled, aiEnabled: config.aiEnabled,
      hasCredentials: sql<boolean>`${config.credentialsCipher} is not null`,
    }).from(store).leftJoin(config, byConnection)
      .where(scoped(store.organizationId, orgId, eq(store.id, connectionId), eligible))
      .for("update", {of: store});
    if (!row) return null;
    if (row.provider !== "hotmart" && credentials)
      throw new ShopSyncError("Use as credenciais da conexão de pedidos desta loja.");
    if (row.provider === "hotmart" && enabled && !credentials && !row.hasCredentials)
      throw new ShopSyncError("Informe o Client ID e o Client Secret da conta de produtor.");
    const replace = enabled !== !!row.enabled || !!credentials;
    if (!replace && !row.enabled) return { refresh: false };

    const secret = credentials && encryptSecret(JSON.stringify({
      token: credentials.clientId, secret: credentials.clientSecret,
    }));
    const changes = {
      enabled, aiEnabled: enabled && (input.aiEnabled ?? row.aiEnabled ?? false),
      ...((!enabled || secret) ? {
        credentialsCipher: secret?.cipher ?? null, credentialsIv: secret?.iv ?? null,
        credentialsTag: secret?.tag ?? null,
      } : {}),
      ...(replace ? {
        lastSync: null, lastAttemptAt: null, syncStartedAt: null, syncError: null, itemCount: 0,
      } : {}),
    };
    await tx.insert(config).values({ organizationId: orgId, connectionId, ...changes })
      .onConflictDoUpdate({ target: [config.organizationId, config.connectionId], set: changes });
    return { refresh: replace && enabled };
  });
}
