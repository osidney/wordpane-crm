"use client";

import { useEffect, useState } from "react";
import { BriefcaseBusiness, GitBranch, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CrmDialog } from "@/components/ui/crm-dialog";
import type { ShopCatalogView } from "@/lib/shop-assistance";
import styles from "./conversation-shop.module.css";

export async function shopAction<T>(endpoint: string, payload: object): Promise<T> {
  const response = await fetch(endpoint, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  }).catch(() => null);
  const result = await response?.json().catch(() => null);
  if (!response?.ok || !result) throw new Error(result?.error?.message ?? "Não foi possível concluir a ação. Tente novamente.");
  return result;
}

/** Nunca desenhar a resposta de outra conversa, mesmo enquanto a consulta nova ainda está em voo. */
export function useShopRequest<T>(url: string | null, delay = 0, revision?: string, refreshMs = 0) {
  const [state, setState] = useState<{ url: string; data?: T; error?: string; unavailable?: boolean }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!url) { setState(undefined); return; }
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let busy = false;
    const load = async () => {
      if (busy || (refreshMs && document.hidden)) return;
      busy = true;
      try {
        const response = await fetch(url, { signal: controller.signal, cache: "no-store" });
        if (refreshMs && [403, 404].includes(response.status)) {
          if (!controller.signal.aborted) setState({ url, unavailable: true });
          return;
        }
        if (!response.ok) throw new Error();
        const data = await response.json() as T;
        if (!controller.signal.aborted) setState({ url, data });
      } catch {
        if (!controller.signal.aborted) setState({ url, error: "Não foi possível consultar a loja." });
      }
      finally {
        busy = false;
        if (refreshMs && !controller.signal.aborted) {
          clearTimeout(timer);
          timer = setTimeout(load, refreshMs);
        }
      }
    };
    timer = setTimeout(load, delay);
    if (refreshMs) document.addEventListener("visibilitychange", load);
    return () => {
      clearTimeout(timer);
      controller.abort();
      document.removeEventListener("visibilitychange", load);
    };
  }, [url, retry, delay, revision, refreshMs]);
  return {
    data: state?.url === url ? state?.data : undefined,
    unavailable: state?.url === url && state?.unavailable,
    error: state?.url === url ? state?.error : undefined,
    refresh: () => setRetry(value => value + 1),
  };
}

export function ShopDeal({ data, endpoint, onLinked, dismiss }: {
  data: ShopCatalogView;
  endpoint: string;
  onLinked: (leadId: string) => void;
  dismiss?: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const share = data.lastShare;
  if (!share || !data.canLink) return null;

  async function link(leadId: string | null) {
    if (saving || !share) return;
    setSaving(true);
    setError("");
    try {
      const result = await shopAction<{ leadId: string }>(endpoint, { action: "link", shareId: share.id, leadId });
      setPicking(false);
      onLinked(result.leadId);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível vincular a negociação.");
    } finally { setSaving(false); }
  }

  return <div className={styles.deal}>
    <GitBranch size={16} aria-hidden/>
    <span title={share.leadTitle ?? share.title} role="status">
      {share.leadTitle ? "Vinculado a " + share.leadTitle : "Link enviado · " + share.title}
    </span>
    <button className={styles.link} type="button" onClick={() => setPicking(true)}>
      {share.leadId ? "Alterar negociação" : "Vincular ao funil"}
    </button>
    {dismiss && <Button variant="ghost" type="button" size="icon" className="size-7" onClick={dismiss}
      aria-label="Dispensar vínculo"><X size={15}/></Button>}
    {picking && <CrmDialog title="Vincular à negociação" description={share.title} compact icon={BriefcaseBusiness}
      busy={saving} onClose={() => setPicking(false)}>
      <div className="grid min-w-0 gap-2">
        {data.deals.map(deal => <Button type="button" key={deal.id} disabled={saving || share.leadId === deal.id}
          className="h-auto min-h-11 justify-start whitespace-normal text-left [overflow-wrap:anywhere]"
          variant="outline" onClick={() => void link(deal.id)}>
          <BriefcaseBusiness size={16} className="shrink-0" aria-hidden/>{deal.title}
        </Button>)}
        <Button type="button" disabled={saving}
          className="h-auto min-h-11 justify-start whitespace-normal text-left [overflow-wrap:anywhere]"
          onClick={() => void link(null)}>
          <Plus size={16} className="shrink-0" aria-hidden/>Nova negociação · {share.title}
        </Button>
        {error && <p className="text-sm text-danger-text" role="alert">{error}</p>}
      </div>
    </CrmDialog>}
  </div>;
}
