import type { ShopCatalogConnection, ShopCatalogItem } from "./shop-catalog";

export type CatalogRow = ShopCatalogItem & {
  favorite: boolean;
  purchased: boolean;
  accessUrl: string | null;
  sends: number;
};
export type ShopCatalogView = {
  items: CatalogRow[];
  connections: ShopCatalogConnection[];
  hasMore: boolean;
  canLink: boolean;
  canManage: boolean;
  lastShare: {
    id: string;
    title: string;
    leadId: string | null;
    leadTitle: string | null;
  } | null;
  deals: { id: string; title: string }[];
};
export const hotmartPurchases = "https://consumer.hotmart.com/";
export function canGuideShopAccess(order: {
  payment?: string | null;
  status?: string | null;
  access?: string | null;
}) {
  return (
    order.payment === "Pago" &&
    !["Cancelado", "Reembolsado", "Estornado", "Falhou", "Parcialmente reembolsado", "Em contestação"].includes(
      order.status ?? "",
    ) &&
    (!order.access || order.access === "Liberado")
  );
}

export function includesShopUrl(text: string, url: string) {
  // Verify an entire URL, not a prefix inside another link.
  return text
    .split(/\s+/u)
    .some((word) => word === url || word.replace(/[.,!?;]+$/u, "") === url);
}
