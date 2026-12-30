export const shopCatalogProviders = [
  "woocommerce", "shopify", "nuvemshop", "mercadolivre", "hotmart",
] as const;

export type ShopCatalogProvider = typeof shopCatalogProviders[number];

export type ShopCatalogProduct = {
  /** Stable identifier including the selected variation or offer. */
  externalId: string;
  productId: string;
  title: string;
  variant: string | null;
  sku: string | null;
  price: number | null;
  currency: string | null;
  imageUrl: string | null;
  url: string;
  available: boolean | null;
  stock?: number | null;
};

export type ShopCatalogConnection = {
  id: string;
  name: string;
  platform: string;
  provider: ShopCatalogProvider;
  digital: boolean;
};

export type ShopCatalogItem = ShopCatalogProduct & {
  id: string;
  connectionId: string;
  store: string;
  platform: string;
  provider: ShopCatalogProvider;
  digital: boolean;
  syncedAt: string;
};

export type ShopCatalogSettings = ShopCatalogConnection & {
  enabled: boolean;
  aiEnabled: boolean;
  hasCredentials: boolean;
  ordersSyncedAt: string | null;
  ordersError: string | null;
  syncedAt: string | null;
  count: number;
  syncing: boolean;
  fresh: boolean;
  error: string | null;
};
