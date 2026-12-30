import { isIP } from "node:net";
import { z } from "zod";
import type { ShopCatalogProduct, ShopCatalogProvider } from "@/lib/shop-catalog";
import { shopJson, ShopSyncError } from "../http";
import { shopAccount, type Credentials } from "../providers";

export type CatalogSource = { provider: ShopCatalogProvider; account: string; credentials: Credentials };

const privateHost = /(?:^|\.)(?:localhost|localdomain|local|internal|intranet|home|lan|arpa|onion|invalid)$/i;
const sensitive = /(?:token|secret|password|signature|authorization|credential|consumer_key|api[-_]?key|access[-_]?key|^key$|^auth$|^nonce$|^sig$)/i;

// Public links are returned to contacts. Never forward shop administration,
// signed downloads, credentials, private hosts, or arbitrary schemes.
export function publicCatalogUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 4096 || !/^https:\/\//i.test(value) || /[\s\\]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.href.length > 4096 ||
        isIP(url.hostname) || privateHost.test(url.hostname) || url.hostname.length > 253 ||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]+$/i.test(url.hostname)) return null;
    if (/\/(?:admin|wp-admin|wp-login\.php|wp-json)(?:\/|$)/i.test(decodeURIComponent(url.pathname))) return null;
    for (const key of url.searchParams.keys()) if (sensitive.test(key)) return null;
    if (url.hash && sensitive.test(decodeURIComponent(url.hash))) return null;
    return url.href;
  } catch { return null; }
}

export const numericId = z.union([z.int().positive(), z.string().regex(/^[1-9]\d{0,29}$/)]).transform(String);
export const text = z.string().trim().min(1).max(1024);
export const cursor = z.string().min(1).max(4096);
export const currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/);
export const stock = z.number().nullish().transform(n => n == null ? null : Math.max(0, n));
export const price = z.union([z.number().nonnegative(), z.string().trim().regex(/^\d+(?:\.\d+)?$/).max(32), z.literal("")])
  .nullish().transform(n => n == null || n === "" ? null : Number(n));

export function label(value: string | null | undefined) {
  return value?.trim().replace(/\s+/g, " ").slice(0, 1024) || null;
}

export function invalidCatalog(): never {
  throw new ShopSyncError("A loja retornou um catálogo incompleto ou inválido. Confira as permissões para ler produtos.");
}

function limitExceeded(): never {
  throw new ShopSyncError("O catálogo excedeu o limite de volume ou de tempo para uma sincronização.");
}

// Never return partial results. An incomplete snapshot would retire valid
// items in the database. shopJson pins public DNS, limits bytes and times out.
export class CatalogReader {
  readonly account: string;
  readonly products: ShopCatalogProduct[] = [];
  private readonly seen = new Set<string>();
  private readonly secrets = new Set<string>();
  private readonly deadline = Date.now() + 180_000;
  private calls = 0;

  constructor(readonly source: CatalogSource) {
    const { provider, account, credentials: { token, secret } } = source;
    this.account = provider === "hotmart" ? account : shopAccount(provider, account);
    if (provider === "woocommerce" && !publicCatalogUrl(this.account)) throw new ShopSyncError("Confira o endereço público da loja.");
    if (!token.trim() || /[\r\n]/.test(token)) throw new ShopSyncError("Confira o token de acesso à loja.");
    this.protect(token);
    if (secret) this.protect(secret);
  }

  protect(value: string) {
    this.secrets.add(value);
    this.secrets.add(encodeURIComponent(value));
  }

  basic() {
    const { token, secret } = this.source.credentials;
    if (!secret?.trim()) throw new ShopSyncError("Confira a chave e o segredo de acesso à loja.");
    const encoded = Buffer.from(token + ":" + secret).toString("base64");
    this.protect(encoded);
    return { Authorization: "Basic " + encoded };
  }

  async read<T>(schema: z.ZodType<T>, url: URL, headers: Record<string, string>, body?: string): Promise<T> {
    if (++this.calls > 650 || Date.now() >= this.deadline) limitExceeded();
    const data = body === undefined ? await shopJson(url, headers) : await shopJson(url, headers, "POST", body);
    if (Date.now() >= this.deadline) limitExceeded();
    const parsed = schema.safeParse(data);
    if (!parsed.success) invalidCatalog();
    return parsed.data;
  }

  add(product: ShopCatalogProduct) {
    if (this.products.length >= 10_000) limitExceeded();
    if (this.seen.has(product.externalId)) invalidCatalog();
    for (const field of Object.values(product)) {
      if (typeof field !== "string") continue;
      for (const secret of this.secrets) {
        if (field === secret || (secret.length >= 6 && field.includes(secret))) invalidCatalog();
      }
    }
    this.seen.add(product.externalId);
    this.products.push(product);
  }
}

export async function* numberedPages<T extends { id:string }>(
  reader: CatalogReader, schema: z.ZodType<T>, url: URL, headers: Record<string, string>, size: number,
) {
  const seen = new Set<string>();
  url.searchParams.set("per_page", String(size));
  for (let page = 1; ; page++) {
    url.searchParams.set("page", String(page));
    const items = await reader.read(z.array(schema).max(size), new URL(url), headers);
    for (const row of items) {
      if (seen.has(row.id)) invalidCatalog();
      seen.add(row.id);
      yield row;
    }
    if (items.length < size) return;
  }
}
