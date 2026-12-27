import { isIP } from "node:net";

/**
 * Limitación de tasa in-process por clave (IP) con ventana deslizante
 * (FR-062). Suficiente para el monolito de una instancia; sin Redis
 * (Constitución II).
 */

type Bucket = {
  /** timestamps (ms) de los intentos */
  hits: number[];
  /** la ventana con la que se llenó: el barrido la necesita */
  windowMs: number;
};

const globalForRl = globalThis as unknown as {
  __wordpanecrmRateLimit?: Map<string, Bucket>;
};

function store(): Map<string, Bucket> {
  if (!globalForRl.__wordpanecrmRateLimit) {
    globalForRl.__wordpanecrmRateLimit = new Map();
  }
  return globalForRl.__wordpanecrmRateLimit;
}

/**
 * Las llaves son por IP en superficies públicas (login, `/api/bot/*`): quien
 * rote IPs —o falsee `x-forwarded-for` si la app queda sin proxy— estrena una
 * llave por request. Sin barrido, el mapa crecería para siempre; con él, la
 * memoria queda acotada por el tráfico de la última ventana.
 */
const SWEEP_AT = 10_000;
let lastSweep = 0;

function sweep(buckets: Map<string, Bucket>, now: number): void {
  if (buckets.size < SWEEP_AT || now - lastSweep < 1000) return;
  lastSweep = now;
  for (const [key, b] of buckets) {
    const last = b.hits[b.hits.length - 1] ?? 0;
    if (last <= now - b.windowMs) buckets.delete(key);
  }
}

export type RateLimitResult = { allowed: boolean; remaining: number };

export function checkRateLimit(
  key: string,
  opts: { windowMs: number; max: number },
  now: number = Date.now()
): RateLimitResult {
  const buckets = store();
  sweep(buckets, now);
  const cutoff = now - opts.windowMs;
  const hits = (buckets.get(key)?.hits ?? []).filter((t) => t > cutoff);

  if (hits.length >= opts.max) {
    buckets.set(key, { hits, windowMs: opts.windowMs });
    return { allowed: false, remaining: 0 };
  }
  hits.push(now);
  buckets.set(key, { hits, windowMs: opts.windowMs });
  return { allowed: true, remaining: opts.max - hits.length };
}

/** Leia apenas a posição preenchida pelos proxies confiáveis. O CRM deve ficar atrás do proxy. */
export function clientIp(headers: Headers | null | undefined): string {
  const configured = process.env.TRUST_PROXY_HOPS ?? "1";
  const hops = /^[1-9][0-9]?$/.test(configured) ? Number(configured) : 1;
  const ip = headers?.get("x-forwarded-for")?.split(",").at(-hops)?.trim();
  return ip && isIP(ip) ? ip : "local";
}

/** Limpa os contadores entre testes. */
export function resetRateLimit(): void {
  store().clear();
  lastSweep = 0;
}

/** Solo para tests: cuántas llaves vivas guarda el limitador. */
export function rateLimitKeys(): number {
  return store().size;
}

/** 10 intentos / 10 minutos por IP en login y registro (FR-062). */
export const AUTH_RATE_LIMIT = { windowMs: 10 * 60 * 1000, max: 10 };
