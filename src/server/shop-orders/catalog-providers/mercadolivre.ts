import { z } from "zod";
import { type CatalogReader, currency, cursor, invalidCatalog, label, numericId, price, publicCatalogUrl, stock, text } from "./common";

const itemId = z.string().regex(/^[A-Z]{3}\d{1,25}$/);
const search = z.object({
  results: z.array(itemId).max(100), scroll_id: cursor.nullish(),
  paging: z.object({ total: z.int().nonnegative() }).optional(),
});
const attributes = z.array(z.object({ id: z.string().nullish(), value_name: z.string().nullish() }));
const item = z.object({
  id: itemId, seller_id: numericId, status: text, title: text, currency_id: currency,
  permalink: z.string().nullish(), price, available_quantity: stock, attributes: attributes.nullish(),
  secure_thumbnail: z.string().nullish(), thumbnail: z.string().nullish(),
  pictures: z.array(z.object({ id: text, secure_url: z.string().nullish(), url: z.string().nullish() })).nullish(),
  variations: z.array(z.object({
    id: numericId, price, available_quantity: stock, attribute_combinations: attributes,
    attributes: attributes.nullish(), picture_ids: z.array(z.string()).nullish(),
  })).nullish(),
});
const batch = z.array(z.object({ id: itemId, status_code: z.literal(200), body: item })).max(20);

function readItem(reader: CatalogReader, product: z.infer<typeof item>) {
  if (product.seller_id !== reader.account) invalidCatalog();
  const url = publicCatalogUrl(product.permalink);
  if (product.status !== "active" || !url) return;
  const sku = (fields: z.infer<typeof attributes> | undefined | null) => label(fields?.find(a => a.id === "SELLER_SKU")?.value_name);
  const variants = product.variations?.length ? product.variations : [null];
  for (const v of variants) {
    const picture = product.pictures?.find(p => p.id === v?.picture_ids?.[0]) ?? product.pictures?.[0];
    const quantity = v ? v.available_quantity : product.available_quantity;
    reader.add({
      productId: product.id, externalId: v ? product.id + ":" + v.id : product.id, title: product.title, url,
      variant: v ? label(v.attribute_combinations.map(a => a.value_name).filter(Boolean).join(" / ")) : null,
      sku: sku(v?.attributes) ?? sku(product.attributes), price: v?.price ?? product.price,
      currency: product.currency_id, available: quantity === null ? null : quantity > 0, stock: quantity,
      imageUrl: publicCatalogUrl(picture?.secure_url ?? picture?.url) ?? publicCatalogUrl(product.secure_thumbnail ?? product.thumbnail),
    });
  }
}

export async function mercadolivre(reader: CatalogReader) {
  const base = "https://api.mercadolibre.com";
  const headers = { Authorization: "Bearer " + reader.source.credentials.token };
  const seen = new Set<string>();
  let scroll: string | null | undefined;
  let total: number | undefined;
  while (true) {
    // Scan is required beyond 1,000 listings. The same scroll ID may
    // legitimately be returned on successive pages, so check item IDs.
    const url = new URL(base + "/users/" + reader.account + "/items/search?status=active&search_type=scan&limit=100");
    if (scroll) url.searchParams.set("scroll_id", scroll);
    const page = await reader.read(search, url, headers);
    total ??= page.paging?.total;
    for (const id of page.results) {
      if (seen.has(id)) invalidCatalog();
      seen.add(id);
    }
    for (let i = 0; i < page.results.length; i += 20) {
      const ids = page.results.slice(i, i + 20);
      const details = new URL(base + "/items/bulk?ids=" + ids.join(","));
      const records = await reader.read(batch, details, headers);
      const expected = new Set(ids);
      for (const entry of records) {
        if (!expected.delete(entry.id) || entry.body.id !== entry.id) invalidCatalog();
        readItem(reader, entry.body);
      }
      if (expected.size) invalidCatalog();
    }
    if (total !== undefined && seen.size === total) return;
    if (total !== undefined && (seen.size > total || !page.results.length || !page.scroll_id)) invalidCatalog();
    if (!page.results.length || !page.scroll_id) return;
    scroll = page.scroll_id;
  }
}
