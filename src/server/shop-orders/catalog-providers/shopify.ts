import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { type CatalogReader, currency, cursor, invalidCatalog, label, numericId, price, publicCatalogUrl, stock, text } from "./common";
import { ShopSyncError } from "../http";

// Page variants directly. A nested products -> variants(first: n) query
// silently drops every variant after n in larger products.
const query = `query Catalog($after: String) {
  shop { currencyCode }
  productVariants(first: 50, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      legacyResourceId title sku price availableForSale inventoryQuantity
      media(first: 1) { nodes { preview { image { url } } } }
      product {
        legacyResourceId status title onlineStoreUrl
        featuredMedia { preview { image { url } } }
      }
    }
  }
}`;

const media = z.object({
  preview: z.object({ image: z.object({ url: z.string() }).nullish() }).nullish(),
});
const response = z.object({
  shop: z.object({ currencyCode: currency }),
  productVariants: z.object({
    pageInfo: z.object({ hasNextPage: z.boolean(), endCursor: cursor.nullish() }),
    nodes: z.array(z.object({
      legacyResourceId: numericId, title: z.string(), sku: z.string().nullish(), price,
      availableForSale: z.boolean(), inventoryQuantity: stock, media: z.object({ nodes: z.array(media) }).nullish(),
      product: z.object({
        legacyResourceId: numericId, status: text, title: text, onlineStoreUrl: z.string().nullable(),
        featuredMedia: media.nullish(),
      }),
    })).max(50),
  }),
});

const graphResponse = z.object({
  errors: z.array(z.unknown()).optional(),
  data: response.nullish(),
  extensions: z.object({
    cost: z.object({
      requestedQueryCost: z.number(),
      throttleStatus: z.object({ currentlyAvailable: z.number(), restoreRate: z.number().positive() }),
    }).nullish(),
  }).optional(),
});

export async function shopify(reader: CatalogReader) {
  const url = new URL("https://" + reader.account + "/admin/api/2026-07/graphql.json");
  const headers = { "X-Shopify-Access-Token": reader.source.credentials.token, "Content-Type": "application/json" };
  const seen = new Set<string>();
  let after: string | null = null;
  while (true) {
    const doc: z.infer<typeof graphResponse> = await reader.read(graphResponse,
      url, headers, JSON.stringify({ query, variables: { after } }));
    if (doc.errors?.length || !doc.data) throw new ShopSyncError("A Shopify recusou a consulta. Confira o acesso de leitura a produtos.");
    const { shop, productVariants: { nodes, pageInfo } } = doc.data;
    for (const v of nodes) {
      const product = v.product;
      const href = publicCatalogUrl(product.onlineStoreUrl);
      if (product.status !== "ACTIVE" || !href) continue;
      const link = new URL(href);
      link.searchParams.set("variant", v.legacyResourceId);
      reader.add({
        productId: product.legacyResourceId, externalId: product.legacyResourceId + ":" + v.legacyResourceId,
        title: product.title, variant: v.title === "Default Title" ? null : label(v.title), sku: label(v.sku),
        price: v.price, currency: shop.currencyCode, url: link.href, stock: v.inventoryQuantity,
        available: v.availableForSale, imageUrl: publicCatalogUrl(v.media?.nodes[0]?.preview?.image?.url)
          ?? publicCatalogUrl(product.featuredMedia?.preview?.image?.url),
      });
    }
    if (!pageInfo.hasNextPage) return;
    if (!pageInfo.endCursor || seen.has(pageInfo.endCursor) || !nodes.length) invalidCatalog();
    after = pageInfo.endCursor;
    seen.add(after);
    const cost = doc.extensions?.cost;
    if (cost && cost.requestedQueryCost > cost.throttleStatus.currentlyAvailable) {
      const deficit = cost.requestedQueryCost - cost.throttleStatus.currentlyAvailable;
      const wait = Math.ceil(1000 * deficit / cost.throttleStatus.restoreRate);
      if (wait > 12_000) throw new ShopSyncError("A Shopify atingiu o limite de consultas. Tente novamente mais tarde.");
      await delay(wait);
    }
  }
}
