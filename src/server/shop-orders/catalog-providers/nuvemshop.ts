import { z } from "zod";
import { type CatalogReader, currency, invalidCatalog, label, numberedPages, numericId, price, publicCatalogUrl, stock, text } from "./common";

const translated = z.record(z.string(), z.string().nullish());
const store = z.object({
  id: numericId, main_currency: currency, main_language: text,
  original_domain: z.string().nullish(), domains: z.array(z.string()).optional(),
});
const product = z.object({
  id: numericId, name: translated, handle: translated, published: z.boolean(), visibility: z.string().optional(),
  images: z.array(z.object({ id: numericId, src: z.string() })),
  variants: z.array(z.object({
    id: numericId, sku: z.string().nullish(), price, promotional_price: price, stock,
    image_id: numericId.nullish(), stock_management: z.boolean(), values: z.array(translated),
  })),
});

export async function nuvemshop(reader: CatalogReader) {
  const base = "https://api.nuvemshop.com.br/2025-03/" + reader.account;
  const headers = {
    Authorization: "Bearer " + reader.source.credentials.token,
    "User-Agent": "WordPane CRM (integracoes@wordpane.com)",
  };
  const info = await reader.read(store, new URL(base + "/store?fields=id,main_currency,main_language,original_domain,domains"), headers);
  if (info.id !== reader.account) invalidCatalog();
  const host = [...(info.domains ?? []), info.original_domain].find(d => d && /^[a-z0-9.-]+$/i.test(d) && publicCatalogUrl("https://" + d));
  if (!host) invalidCatalog();
  const lang = info.main_language.split(/[-_]/)[0]!;
  const prefix = lang === "pt" ? "produtos" : lang === "es" ? "productos" : "products";
  const content = (field: z.infer<typeof translated>) => label(field[lang]) ?? label(field.pt) ?? label(Object.values(field).find(Boolean));
  const listing = new URL(base + "/products?published=true&fields=id,name,handle,published,visibility,images,variants");
  for await (const item of numberedPages(reader, product, listing, headers, 50)) {
    if (!item.published || (item.visibility && item.visibility !== "visible")) continue;
    const title = content(item.name);
    const handle = content(item.handle);
    if (!title || !handle || /^[.]+$|[/?#\\]/.test(handle)) invalidCatalog();
    for (const v of item.variants) {
      const url = new URL("https://" + host + "/" + prefix + "/" + encodeURIComponent(handle) + "/");
      url.searchParams.set("variant", v.id);
      const image = item.images.find(image => image.id === v.image_id) ?? item.images[0];
      const promo = v.promotional_price;
      reader.add({
        productId: item.id, externalId: item.id + ":" + v.id, title, url: url.href,
        variant: label(v.values.map(content).filter(Boolean).join(" / ")), sku: label(v.sku),
        price: promo !== null && v.price !== null && promo < v.price ? promo : v.price, currency: info.main_currency,
        imageUrl: publicCatalogUrl(image?.src.startsWith("//") ? "https:" + image.src : image?.src),
        stock: v.stock_management ? v.stock : null,
        available: !v.stock_management ? true : v.stock === null ? null : v.stock > 0,
      });
    }
  }
}
