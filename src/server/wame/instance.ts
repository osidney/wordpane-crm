import { z } from "zod";

export function wameDiagnosticEnabled() {
  return process.env.WAME_DIAGNOSTIC_ENABLED === "true";
}

// A chave é um único segmento opaco da URL do provedor. Nunca aceite URLs ou caminhos.
export const wameKey = z.string().trim().min(1).max(256)
  .regex(/^[A-Za-z0-9_-]+$/, "Informe apenas a chave da instância WAME.");

const snapshot = z.object({
  status: z.literal(200),
  instance: z.object({
    blocked: z.boolean(),
    phoneConnected: z.boolean(),
    webhook: z.object({ allowWebhook: z.boolean().optional() }).nullish(),
  }),
});

export type WameSnapshot = {
  ok: true;
  connected: boolean;
  blocked: boolean;
  webhook: "enabled" | "disabled" | "unknown";
};
type Failure = "credentials" | "rate_limited" | "unavailable" | "invalid_response";

export async function inspectWameInstance(key: string): Promise<WameSnapshot | { ok: false; reason: Failure }> {
  const parsed = wameKey.safeParse(key);
  if (!parsed.success) return { ok: false, reason: "credentials" };

  // A URL contém uma credencial. Não registrar erros brutos nem seguir redirects.
  try {
    const res = await fetch(`https://server.wame.api.br/${parsed.data}/instance`, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    if (res.status === 401 || res.status === 403) return { ok: false, reason: "credentials" };
    if (res.status === 429) return { ok: false, reason: "rate_limited" };
    if (!res.ok) return { ok: false, reason: "unavailable" };
    const result = snapshot.safeParse(await res.json().catch(() => null));
    if (!result.success) return { ok: false, reason: "invalid_response" };
    const { phoneConnected, blocked, webhook } = result.data.instance;
    return {
      ok: true,
      connected: phoneConnected,
      blocked,
      webhook: webhook?.allowWebhook === undefined ? "unknown" : webhook.allowWebhook ? "enabled" : "disabled",
    };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}
