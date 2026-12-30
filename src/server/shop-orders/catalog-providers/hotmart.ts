import { z } from "zod";
import { type CatalogReader, currency, cursor, invalidCatalog, label, price, publicCatalogUrl, text } from "./common";

const product = z.object({ ucode: z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/), name: text, status: text });
const offer = z.object({
  code: z.string().regex(/^[a-zA-Z0-9_-]{1,150}$/), name: z.string().nullish(),
  direct_offer_link_for_creator: z.string().nullish(),
  price: z.object({ value: price, currency_code: currency }),
});
const api = "https://developers.hotmart.com/products/api/v1/products";

async function* pages<T>(reader: CatalogReader, schema: z.ZodType<T>, path: string, token: string) {
  const page = z.object({
    items: z.array(schema).max(50), page_info: z.object({ next_page_token: cursor.nullish() }),
  });
  const seen = new Set<string>();
  let next: string | null | undefined;
  do {
    const url = new URL(api + path);
    url.searchParams.set("max_results", "50");
    if (next) url.searchParams.set("page_token", next);
    const data = await reader.read(page, url, { Authorization: "Bearer " + token });
    yield* data.items;
    next = data.page_info.next_page_token;
    if (next && (seen.has(next) || !data.items.length)) invalidCatalog();
    if (next) seen.add(next);
  } while (next);
}

export async function hotmart(reader: CatalogReader) {
  // These credentials belong to the producer's API application. Never reuse
  // the webhook Hottok, put secrets in a URL or persist the access token.
  const { token, secret } = reader.source.credentials;
  const authorization = await reader.read(z.object({ access_token: z.string().min(1).max(16384).regex(/^\S+$/) }),
    new URL("https://api-sec-vlc.hotmart.com/security/oauth/token"),
    { ...reader.basic(), "Content-Type": "application/x-www-form-urlencoded" },
    new URLSearchParams({ grant_type: "client_credentials", client_id: token, client_secret: secret! }).toString());
  reader.protect(authorization.access_token);
  for await (const item of pages(reader, product, "", authorization.access_token)) {
    if (item.status !== "ACTIVE") continue;
    for await (const v of pages(reader, offer, "/" + item.ucode + "/offers", authorization.access_token)) {
      const href = publicCatalogUrl(v.direct_offer_link_for_creator);
      if (!href) continue;
      const url = new URL(href);
      if (url.hostname !== "pay.hotmart.com" || url.pathname === "/" ||
          (url.searchParams.has("off") && url.searchParams.get("off") !== v.code)) continue;
      reader.add({
        productId: item.ucode, externalId: item.ucode + ":" + v.code, title: item.name,
        variant: label(v.name) ?? "Oferta " + v.code, sku: v.code, imageUrl: null,
        price: v.price.value, currency: v.price.currency_code, stock: null, available: true, url: href,
      });
    }
  }
}
