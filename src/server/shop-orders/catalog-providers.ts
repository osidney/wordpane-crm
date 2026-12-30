import type { ShopCatalogProduct } from "@/lib/shop-catalog";
import { ShopSyncError } from "./http";
import { CatalogReader, type CatalogSource } from "./catalog-providers/common";
import { hotmart } from "./catalog-providers/hotmart";
import { mercadolivre } from "./catalog-providers/mercadolivre";
import { nuvemshop } from "./catalog-providers/nuvemshop";
import { shopify } from "./catalog-providers/shopify";
import { woocommerce } from "./catalog-providers/woocommerce";

export { publicCatalogUrl } from "./catalog-providers/common";

const adapters = { hotmart, mercadolivre, nuvemshop, shopify, woocommerce };

export async function fetchShopCatalog(source: CatalogSource): Promise<ShopCatalogProduct[]> {
  if (!Object.hasOwn(adapters, source.provider)) throw new ShopSyncError("Esta loja não oferece leitura do catálogo.");
  try {
    const reader = new CatalogReader(source);
    await adapters[source.provider](reader);
    return reader.products;
  } catch (e) {
    if (e instanceof ShopSyncError) throw e;
    // Do not expose raw network, URL, header or parsing errors to settings.
    throw new ShopSyncError("Não foi possível consultar o catálogo da loja.");
  }
}
