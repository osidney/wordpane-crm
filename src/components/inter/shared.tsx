import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import type { InterChargeState, InterChargeView, InterEnvironment } from "@/lib/inter";

export const labels = {
  issuing: "Em emissão",
  open: "Em aberto",
  paid: "Recebida",
  expired: "Expirada",
  cancelled: "Cancelada",
  review: "Em análise",
  failed: "Falhou",
} satisfies Record<InterChargeState, string>;

export function ChargeStatus({ state }: Pick<InterChargeView, "state">) {
  const variant = state === "paid" ? "success" : state === "failed" ? "destructive"
    : state === "review" || state === "issuing" ? "warning" : "secondary";
  return <Badge className="w-fit whitespace-nowrap" variant={variant}>{labels[state]}</Badge>;
}

export function environmentLabel(environment: InterEnvironment, local: boolean) {
  if (local) return "Demonstração";
  return environment === "sandbox" ? "Sandbox" : "Produção";
}

export function dateLabel(value: string) {
  if (/^\d{4}-\d\d-\d\d$/.test(value)) return value.split("-").reverse().join("/");
  return new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date(value));
}

export function problem(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

export function Alert({ message }: { message: string }) {
  return message ? (
    <p role="alert" className="rounded-xl border border-danger-soft bg-danger-tint p-3 text-sm text-danger-text">{message}</p>
  ) : null;
}

export async function request<T>(url: string, payload?: object, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    signal,
    cache: "no-store",
    ...(payload
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }
      : {}),
  }).catch(() => null);
  const json = await response?.json().catch(() => null);
  if (!response?.ok || !json) {
    throw new Error(typeof json?.error?.message === "string"
      ? json.error.message
      : "Falha na comunicação com o CRM. Atualize os dados antes de tentar novamente.");
  }
  return json as T;
}

export function useQuery<T>(url: string, revision = 0, delay = 0) {
  const [result, setResult] = useState<{ url: string; revision: number; data?: T; error?: string }>();
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const data = await request<T>(url, undefined, controller.signal);
        if (!controller.signal.aborted) setResult({ url, revision, data });
      } catch (e) {
        if (!controller.signal.aborted) setResult({ url, revision, error: problem(e) });
      }
    }, delay);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [url, revision, delay]);
  const loading = !!url && (result?.url !== url || result.revision !== revision);
  return { loading, data: result?.data, error: loading ? "" : result?.error || "" };
}
