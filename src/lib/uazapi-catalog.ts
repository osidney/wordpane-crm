export type CatalogCardProduct = {
  id: string;
  name: string;
  description: string;
  imageUrl: string;
  priceLabel: string;
  sku?: string;
  unit?: string;
};

export type NativeCatalogProduct = CatalogCardProduct & {
  hidden: boolean;
  restricted: boolean;
  status?: string;
};
