import { z } from "zod";
import { type CatalogReader, currency, label, numberedPages, numericId, price, publicCatalogUrl, stock, text } from "./common";

const image = z.object({ src: z.string().nullish() });
const fields = {
  id: numericId, status: text, sku: z.string().nullish(), price, permalink: z.string().nullish(),
  stock_status: z.string().nullish(), stock_quantity: stock, purchasable: z.boolean().nullish(),
};
const product = z.object({
  ...fields, name: text, type: text, images: z.array(image).nullish(), catalog_visibility: z.string().optional(),
  variations: z.array(numericId).optional(),
});
const variation = z.object({
  ...fields, image: image.nullish(), attributes: z.array(z.object({ option: z.string() })),
  manage_stock: z.union([z.boolean(), z.literal("parent")]).optional(),
});

function availability(item: z.infer<typeof variation> | z.infer<typeof product>) {
  if (item.purchasable === false || item.stock_status === "outofstock") return false;
  if (item.stock_status === "instock" || item.stock_status === "onbackorder") return true;
  return item.stock_quantity === null ? null : item.stock_quantity > 0;
}

export async function woocommerce(reader: CatalogReader) {
  const api = reader.account + "/wp-json/wc/v3";
  const headers = reader.basic();
  // wc/v3 returns decimal prices in the store's configured currency.
  const money = await reader.read(z.object({ value: currency }), new URL(api + "/settings/general/woocommerce_currency"), headers);
  function pages(path: string, extra: string) {
    const endpoint = new URL(api + path);
    endpoint.search = new URLSearchParams({
      status: "publish", order: "asc", orderby: "id", _fields: Object.keys(fields).join(",") + "," + extra,
    }).toString();
    return endpoint;
  }
  const listing = pages("/products", "name,type,images,catalog_visibility,variations");
  for await (const item of numberedPages(reader, product, listing, headers, 50)) {
    if (item.status !== "publish" || item.catalog_visibility === "hidden") continue;
    const base = {
      productId: item.id, title: item.name, currency: money.value, imageUrl: publicCatalogUrl(item.images?.[0]?.src),
    };
    if (item.type === "variable" || item.type === "variable-subscription" || item.variations?.length) {
      const variants = pages("/products/" + item.id + "/variations", "image,attributes,manage_stock");
      for await (const v of numberedPages(reader, variation, variants, headers, 50)) {
        const url = publicCatalogUrl(v.permalink);
        if (!url || v.status !== "publish") continue;
        reader.add({
          ...base, externalId: item.id + ":" + v.id, url, price: v.price,
          variant: label(v.attributes.map(a => a.option).filter(Boolean).join(" / ")),
          sku: label(v.sku) ?? label(item.sku), imageUrl: publicCatalogUrl(v.image?.src) ?? base.imageUrl,
          stock: v.manage_stock === "parent" ? item.stock_quantity : v.stock_quantity,
          available: availability(v),
        });
      }
    } else {
      const url = publicCatalogUrl(item.permalink);
      if (!url) continue;
      reader.add({
        ...base, externalId: item.id, url, price: item.price, variant: null,
        sku: label(item.sku), stock: item.stock_quantity, available: availability(item),
      });
    }
  }
}
